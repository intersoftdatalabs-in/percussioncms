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

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { DeveloperSection } from "../app/deepLinks/allowlists";
import { catalogColors } from "./catalogStyles";
import {
  DEVELOPER_DOMAINS,
  domainLabel,
  domainOf,
  domainSections,
  filterDomainSections,
  type DeveloperDomainId,
} from "./developerDomains";
import { DEV_MSG } from "./messages";

export interface DeveloperDomainTreeProps {
  active: DeveloperSection;
  sectionLabels: Record<DeveloperSection, string>;
  onSelect: (section: DeveloperSection) => void;
}

const treeItemStyle = (selected: boolean): React.CSSProperties => ({
  display: "flex",
  width: "100%",
  textAlign: "left",
  padding: "6px 10px 6px 22px",
  border: "none",
  borderLeft: selected
    ? `3px solid ${catalogColors.accent}`
    : "3px solid transparent",
  background: selected ? "#ebf8ff" : "transparent",
  fontWeight: selected ? 600 : 400,
  color: selected ? catalogColors.accent : catalogColors.text,
  cursor: "pointer",
  fontSize: "0.9rem",
});

const domainHeaderStyle: React.CSSProperties = {
  display: "flex",
  width: "100%",
  alignItems: "center",
  gap: "6px",
  padding: "8px 10px 4px",
  border: "none",
  background: "transparent",
  cursor: "pointer",
  fontSize: "0.75rem",
  fontWeight: 700,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  color: catalogColors.muted,
};

/**
 * Left domain tree for the 3-pane Developer shell (#7498).
 *
 * Grouped Content/Assembly/UI/Security/System + Pipeline Apps navigation over
 * the existing section slugs. Back-compat: tree items keep the legacy
 * `tab-developer-<section>` testids and `aria-selected` so catalog specs and
 * deep links (#6578) keep working.
 *
 * Keyboard (mirrors #6713/#7390): Up/Down/Home/End move between visible
 * items, Left/Right collapse/expand a domain, Enter/Space selects, Escape
 * returns focus to the element that held it before the tree took focus.
 */
export function DeveloperDomainTree({
  active,
  sectionLabels,
  onSelect,
}: DeveloperDomainTreeProps): React.ReactElement {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const rootRef = useRef<HTMLDivElement | null>(null);
  /** Element that held focus before the tree took it; Escape restores it. */
  const focusReturnRef = useRef<HTMLElement | null>(null);
  const activeItemRef = useRef<HTMLButtonElement | null>(null);

  const activeDomain = domainOf(active);

  // The active domain is always expanded so the current section stays visible.
  const isCollapsed = useCallback(
    (domain: string): boolean => {
      if (domain === activeDomain) {
        return false;
      }
      return collapsed[domain] ?? false;
    },
    [activeDomain, collapsed],
  );

  const visible = useMemo(() => {
    const out: { domain: DeveloperDomainId; sections: DeveloperSection[] }[] = [];
    for (const domain of DEVELOPER_DOMAINS) {
      const sections = filterDomainSections(
        domainSections(domain),
        sectionLabels,
        query,
      );
      if (sections.length > 0 && !isCollapsed(domain)) {
        out.push({ domain, sections });
      } else if (sections.length > 0) {
        out.push({ domain, sections: [] });
      }
    }
    return out;
  }, [query, sectionLabels, isCollapsed]);

  /** Flat visible section order for arrow-key movement. */
  const flatSections = useMemo(
    () => visible.flatMap((g) => g.sections),
    [visible],
  );

  const filterInputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());

  const focusSection = useCallback((section: DeveloperSection): void => {
    const el = itemRefs.current.get(section);
    if (el && typeof el.focus === "function") {
      el.focus();
    }
  }, []);

  const toggleDomain = useCallback((domain: string): void => {
    setCollapsed((prev) => ({ ...prev, [domain]: !(prev[domain] ?? false) }));
  }, []);

  // Capture the pre-tree focus target once, for Escape focus-return.
  // Prefer the focus event's relatedTarget: when focus arrives via Tab or
  // click, document.activeElement already points inside the tree.
  const captureFocusReturn = useCallback(
    (e?: { relatedTarget?: unknown }): void => {
      if (focusReturnRef.current) {
        return;
      }
      const from = e?.relatedTarget;
      if (from instanceof HTMLElement) {
        focusReturnRef.current = from;
        return;
      }
      const ae = document.activeElement;
      if (
        ae instanceof HTMLElement &&
        rootRef.current &&
        !rootRef.current.contains(ae)
      ) {
        focusReturnRef.current = ae;
      }
    },
    [],
  );

  const handleTreeKeyDown = useCallback(
    (e: React.KeyboardEvent): void => {
      const target =
        e.target instanceof HTMLElement ? e.target : null;
      // Form fields (domain filter) keep native editing: tree shortcuts
      // only apply to tree controls, never to text entry.
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      const section = target ? target.getAttribute("data-section") : null;
      const idx = section ? flatSections.indexOf(section as DeveloperSection) : -1;

      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          focusSection(flatSections[idx + 1] ?? flatSections[0]);
          break;
        case "ArrowUp":
          e.preventDefault();
          focusSection(
            flatSections[idx - 1] ?? flatSections[flatSections.length - 1],
          );
          break;
        case "Home":
          e.preventDefault();
          focusSection(flatSections[0]);
          break;
        case "End":
          e.preventDefault();
          focusSection(flatSections[flatSections.length - 1]);
          break;
        case "Enter":
        case " ":
          if (section) {
            e.preventDefault();
            onSelect(section as DeveloperSection);
          }
          break;
        case "Escape": {
          e.preventDefault();
          const back = focusReturnRef.current;
          focusReturnRef.current = null;
          if (back && typeof back.focus === "function") {
            back.focus();
          } else if (typeof filterInputRef.current?.focus === "function") {
            filterInputRef.current.focus();
          }
          break;
        }
        default:
          break;
      }
    },
    [flatSections, focusSection, onSelect],
  );

  const handleDomainKeyDown = useCallback(
    (domain: string) =>
      (e: React.KeyboardEvent): void => {
        if (e.key === "ArrowRight" && isCollapsed(domain)) {
          e.preventDefault();
          toggleDomain(domain);
        } else if (e.key === "ArrowLeft" && !isCollapsed(domain)) {
          e.preventDefault();
          toggleDomain(domain);
        } else if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleDomain(domain);
        }
      },
    [isCollapsed, toggleDomain],
  );

  // Keep the active tree item scrolled into view on section change.
  useEffect(() => {
    const el = activeItemRef.current;
    if (el && typeof el.scrollIntoView === "function") {
      try {
        el.scrollIntoView({ block: "nearest" });
      } catch {
        /* jsdom / non-visual hosts: scroll is a no-op */
      }
    }
  }, [active]);

  return (
    <div
      ref={rootRef}
      className="perc-developer-domain-tree"
      data-testid="developer-domain-tree"
      onFocusCapture={captureFocusReturn}
      onKeyDown={handleTreeKeyDown}
      style={{ display: "flex", flexDirection: "column", minHeight: 0 }}
    >
      <div style={{ padding: "0 4px 8px" }}>
        <label
          htmlFor="developer-domain-filter"
          style={{
            position: "absolute",
            width: "1px",
            height: "1px",
            overflow: "hidden",
            clip: "rect(0 0 0 0)",
          }}
        >
          {DEV_MSG.TREE_FILTER_LABEL}
        </label>
        <input
          ref={filterInputRef}
          id="developer-domain-filter"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={DEV_MSG.TREE_FILTER_PLACEHOLDER}
          data-testid="developer-domain-filter"
          style={{
            width: "100%",
            padding: "6px 8px",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
            fontSize: "0.85rem",
          }}
        />
      </div>
      <div
        role="tree"
        aria-label={DEV_MSG.TREE_LABEL}
        data-testid="developer-domain-tree-nodes"
        style={{ overflowY: "auto", minHeight: 0 }}
      >
        {visible.map(({ domain, sections }) => {
          const collapsedNow = isCollapsed(domain);
          return (
            <div key={domain} role="presentation">
              <button
                type="button"
                role="treeitem"
                aria-expanded={!collapsedNow}
                aria-controls={`developer-domain-group-${domain}`}
                data-testid={`developer-domain-${domain}`}
                onClick={() => toggleDomain(domain)}
                onKeyDown={handleDomainKeyDown(domain)}
                style={domainHeaderStyle}
              >
                <span aria-hidden="true">
                  {collapsedNow ? "▸" : "▾"}
                </span>
                {domainLabel(domain)}
                <span
                  style={{
                    marginLeft: "auto",
                    fontWeight: 400,
                    fontSize: "0.72rem",
                  }}
                >
                  {collapsedNow
                    ? DEV_MSG.TREE_EXPAND
                    : DEV_MSG.TREE_COLLAPSE}
                </span>
              </button>
              {!collapsedNow && (
                <div
                  role="group"
                  id={`developer-domain-group-${domain}`}
                  aria-label={domainLabel(domain)}
                >
                  {sections.map((section) => {
                    const selected = active === section;
                    return (
                      <button
                        key={section}
                        ref={(el) => {
                          if (el) {
                            itemRefs.current.set(section, el);
                            if (selected) {
                              activeItemRef.current = el;
                            }
                          } else {
                            itemRefs.current.delete(section);
                            if (activeItemRef.current?.getAttribute("data-section") === section) {
                              activeItemRef.current = null;
                            }
                          }
                        }}
                        type="button"
                        role="treeitem"
                        aria-selected={selected}
                        id={`tab-developer-${section}`}
                        data-section={section}
                        data-testid={`tab-developer-${section}`}
                        onClick={() => onSelect(section)}
                        style={treeItemStyle(selected)}
                      >
                        {sectionLabels[section]}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
