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

import React, { useMemo, useRef } from "react";
import {
  backButton,
  catalogColors,
  monoCell,
  mutedCell,
  stickyDetailTabs,
} from "./catalogStyles";
import { useDeveloperDetailActive } from "./DeveloperShellContext";

export interface DeveloperObjectTab {
  id: string;
  label: string;
  count?: number;
  hidden?: boolean;
  content: React.ReactNode;
}

export interface DeveloperObjectEditorProps {
  testId: string;
  testIdPrefix: string;
  backLabel: string;
  backAriaLabel?: string;
  backTestId: string;
  onBack: () => void;
  title?: React.ReactNode;
  titleTestId?: string;
  subtitle?: React.ReactNode;
  badges?: React.ReactNode;
  toolbar?: React.ReactNode;
  banners?: React.ReactNode;
  tabs: DeveloperObjectTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  tabListLabel: string;
  loading?: React.ReactNode;
  extra?: React.ReactNode;
}

const tabButtonStyle = (active: boolean): React.CSSProperties => ({
  background: active ? "#ebf8ff" : "transparent",
  border: "none",
  borderBottom: active
    ? `2px solid ${catalogColors.accent}`
    : "2px solid transparent",
  padding: "8px 14px",
  cursor: "pointer",
  font: "inherit",
  fontWeight: active ? 600 : 400,
  color: active ? catalogColors.accent : catalogColors.text,
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  whiteSpace: "nowrap",
});

const countBadgeStyle = (active: boolean): React.CSSProperties => ({
  fontSize: "0.75rem",
  padding: "1px 6px",
  borderRadius: "10px",
  background: active ? catalogColors.accent : catalogColors.headerBorder,
  color: active ? "#fff" : catalogColors.muted,
  fontWeight: 600,
});

/**
 * Shared Workbench-style multi-page object editor frame (mirroring
 * rx732 PSMultiPageEditorBase). Auto-collapses the shell's right context rail
 * while mounted and renders a sticky header + WAI-ARIA tablist over mounted
 * tab panels so unsaved edits survive tab switches.
 */
export function DeveloperObjectEditor({
  testId,
  testIdPrefix,
  backLabel,
  backAriaLabel,
  backTestId,
  onBack,
  title,
  titleTestId,
  subtitle,
  badges,
  toolbar,
  banners,
  tabs,
  activeTab,
  onTabChange,
  tabListLabel,
  loading,
  extra,
}: DeveloperObjectEditorProps): React.ReactElement {
  useDeveloperDetailActive(true);

  const visibleTabs = useMemo(
    () => tabs.filter((t) => !t.hidden),
    [tabs],
  );
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());

  const resolvedActiveTab = useMemo(() => {
    if (visibleTabs.some((t) => t.id === activeTab)) {
      return activeTab;
    }
    return visibleTabs[0]?.id ?? activeTab;
  }, [visibleTabs, activeTab]);

  function handleTabKeyDown(
    index: number,
    e: React.KeyboardEvent<HTMLButtonElement>,
  ) {
    if (visibleTabs.length === 0) return;
    let nextIndex = -1;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % visibleTabs.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + visibleTabs.length) % visibleTabs.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = visibleTabs.length - 1;
    }
    if (nextIndex < 0) return;
    e.preventDefault();
    const target = visibleTabs[nextIndex];
    onTabChange(target.id);
    const btn = tabRefs.current.get(target.id);
    if (btn && typeof btn.focus === "function") {
      btn.focus();
    }
  }

  return (
    <div data-testid={testId}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px 12px",
          marginBottom: "8px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <button
            type="button"
            data-testid={backTestId}
            aria-label={backAriaLabel}
            onClick={onBack}
            style={{ ...backButton, marginBottom: 0 }}
          >
            ← {backLabel}
          </button>
          {title ? (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <h2
                  style={{ margin: 0, fontSize: "1.15rem" }}
                  data-testid={titleTestId}
                >
                  {title}
                </h2>
                {badges}
              </div>
              {subtitle ? (
                <div style={{ ...mutedCell, ...monoCell, fontSize: "0.82rem" }}>
                  {subtitle}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        {toolbar ? <div>{toolbar}</div> : null}
      </div>

      {banners ? <div style={{ marginBottom: "8px" }}>{banners}</div> : null}

      {loading ? (
        loading
      ) : (
        <>
          <div
            role="tablist"
            aria-label={tabListLabel}
            data-testid={`${testIdPrefix}-tabs`}
            style={stickyDetailTabs}
          >
            {visibleTabs.map((t, index) => {
              const isActive = t.id === resolvedActiveTab;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`${testIdPrefix}-tab-${t.id}`}
                  data-testid={`${testIdPrefix}-tab-${t.id}`}
                  aria-selected={isActive}
                  aria-controls={`${testIdPrefix}-tabpanel-${t.id}`}
                  tabIndex={isActive ? 0 : -1}
                  ref={(el) => {
                    if (el) {
                      tabRefs.current.set(t.id, el);
                    } else {
                      tabRefs.current.delete(t.id);
                    }
                  }}
                  onClick={() => onTabChange(t.id)}
                  onKeyDown={(e) => handleTabKeyDown(index, e)}
                  style={tabButtonStyle(isActive)}
                >
                  <span>{t.label}</span>
                  {t.count != null ? (
                    <span style={countBadgeStyle(isActive)}>{t.count}</span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {visibleTabs.map((t) => {
            const isActive = t.id === resolvedActiveTab;
            return (
              <div
                key={t.id}
                role="tabpanel"
                id={`${testIdPrefix}-tabpanel-${t.id}`}
                data-testid={`${testIdPrefix}-tabpanel-${t.id}`}
                aria-labelledby={`${testIdPrefix}-tab-${t.id}`}
                hidden={!isActive}
              >
                {t.content}
              </div>
            );
          })}
        </>
      )}

      {extra}
    </div>
  );
}
