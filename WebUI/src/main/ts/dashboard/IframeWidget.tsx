/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React, { useEffect, useRef, useState } from "react";
import { styles } from "./dashboard.styles";
import { message, MSG } from "../i18n/message";

const STORAGE_KEY = "perc.home.gadget.iframe.src";

export interface IframeWidgetProps {
  title?: string;
  refreshInterval?: number;
  /** Optional embed URL from props; otherwise sessionStorage. */
  src?: string;
}

/**
 * Allow only absolute http(s) URLs for iframe src.
 * Blocks javascript:/data:/etc. and rejects unparseable values (CodeQL js/xss-through-dom).
 */
export function sanitizeEmbedUrl(raw: string): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return null;
  }
  try {
    // Absolute URL only — no relative resolution from page origin.
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      return null;
    }
    // Normalize; never return the raw DOM/session string to the sink.
    return u.toString();
  } catch {
    return null;
  }
}

function readStoredUrl(): string {
  try {
    if (typeof sessionStorage === "undefined") {
      return "";
    }
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return "";
    }
    return sanitizeEmbedUrl(raw) ?? "";
  } catch {
    return "";
  }
}

/**
 * Classic iframe gadget embeds a configured URL.
 * URL can be passed as prop or saved in sessionStorage (no CMS embed API).
 * Only http(s) URLs are accepted for the iframe {@code src} attribute.
 */
export const IframeWidget: React.FC<IframeWidgetProps> = ({
  title,
  src: srcProp,
}) => {
  const heading = title ?? message(MSG.GADGET_EXTERNAL_CONTENT);
  const initialSafe =
    sanitizeEmbedUrl(srcProp ?? "") || readStoredUrl() || "";
  const [draft, setDraft] = useState(initialSafe);
  const [active, setActive] = useState(initialSafe);
  const [error, setError] = useState<string | null>(null);

  // Previous src prop — distinguishes an initial omitted prop (restore the
  // sessionStored URL) from an explicit reset after a prop change.
  const prevSrcRef = useRef<string | undefined>(srcProp);

  // Sync the sanitized active URL with prop changes (issue #8011): saving a
  // new URL in Edit Settings changes the iframe src prop, but useState init
  // alone leaves the mounted tile on the old page until remount.
  useEffect(() => {
    const safe = sanitizeEmbedUrl(srcProp ?? "");
    if (safe) {
      setDraft(safe);
      setActive(safe);
      setError(null);
    } else if (srcProp === undefined || srcProp === "") {
      // Explicit reset (settings field cleared) — restore the no-URL
      // default. Only clears when transitioning from a defined prop; an
      // initially omitted prop keeps the sessionStorage restore above.
      if (prevSrcRef.current !== undefined && prevSrcRef.current !== "") {
        setDraft("");
        setActive("");
        setError(null);
        try {
          sessionStorage.removeItem(STORAGE_KEY);
        } catch {
          /* ignore */
        }
      }
    }
    prevSrcRef.current = srcProp;
    // Invalid non-empty srcProp: keep the current draft/active (never
    // clobber the mounted tile with an unsanitizable value).
  }, [srcProp]);

  const apply = () => {
    const safe = sanitizeEmbedUrl(draft);
    if (!safe) {
      setError(message(MSG.DASHBOARD.WIDGETS.IFRAME.INVALID_URL));
      setActive("");
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }
      return;
    }
    setError(null);
    setActive(safe);
    try {
      sessionStorage.setItem(STORAGE_KEY, safe);
    } catch {
      /* ignore quota / private mode */
    }
  };

  return (
    <div
      style={styles.widget}
      data-testid="iframe-widget"
      data-mkd-lang-ignore="1"
    >
      <div style={styles.widgetTitle}>{heading}</div>
      <div style={styles.widgetContent}>
        <div
          style={{
            display: "flex",
            gap: 8,
            marginBottom: 8,
            flexWrap: "wrap",
          }}
        >
          <input
            type="url"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={message(MSG.DASHBOARD.WIDGETS.IFRAME.URL_PLACEHOLDER)}
            data-testid="iframe-src-input"
            style={{
              flex: 1,
              minWidth: 160,
              padding: "6px 8px",
              border: "1px solid #ccc",
              borderRadius: 4,
            }}
          />
          <button
            type="button"
            onClick={apply}
            data-testid="iframe-src-apply"
            style={{ padding: "6px 12px" }}
          >
            {message(MSG.DASHBOARD.WIDGETS.IFRAME.LOAD)}
          </button>
        </div>
        {error ? (
          <p
            data-testid="iframe-src-error"
            style={{ fontSize: "0.85em", color: "#c62828", margin: "0 0 8px" }}
          >
            {error}
          </p>
        ) : null}
        {active ? (
          <iframe
            // Same string as widget heading: prop title or MSG.GADGET_EXTERNAL_CONTENT fallback
            // (intentional a11y — avoids empty/undefined title when prop omitted).
            title={heading}
            src={active}
            // Restrictive sandbox: no same-origin + scripts combo.
            sandbox="allow-scripts allow-popups allow-forms"
            referrerPolicy="no-referrer"
            style={{ width: "100%", height: 320, border: "1px solid #eee" }}
          />
        ) : (
          <p style={{ fontSize: "0.9em", color: "#666", margin: 0 }}>
            {message(MSG.DASHBOARD.WIDGETS.IFRAME.HINT)}
          </p>
        )}
      </div>
    </div>
  );
};

export default IframeWidget;
