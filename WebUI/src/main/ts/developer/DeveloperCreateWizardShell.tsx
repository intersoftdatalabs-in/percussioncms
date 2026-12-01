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

import React, { useEffect, useRef } from "react";
import { backButton, catalogColors } from "./catalogStyles";
import { DEV_MSG } from "./messages";

/**
 * One step in a create-flow wizard. Steps are presentation only — the caller
 * owns field state, validation, and the final create POST.
 */
export interface DeveloperCreateWizardStep {
  /** Stable step id (not rendered; for caller bookkeeping). */
  id: string;
  /** Visible step title (already through {@code DEV_MSG}). */
  title: string;
}

interface DeveloperCreateWizardShellProps {
  /** Prefix for shell chrome testids ({@code <prefix>-wizard-next}, ...). */
  testIdPrefix: string;
  /** Wizard heading text (already through {@code DEV_MSG}). */
  title: string;
  /** Stable testid for the heading (caller keeps its panel testid). */
  titleTestId: string;
  /** Exit (top back) button text + handler. */
  exitLabel: string;
  exitTestId: string;
  exitAriaLabel?: string;
  onExit: () => void;
  /** Ordered steps; at least two. The caller renders the current step body. */
  steps: readonly DeveloperCreateWizardStep[];
  /** Zero-based index of the visible step. */
  stepIndex: number;
  onStepChange: (index: number) => void;
  /**
   * Whether the visible (non-final) step may advance. The final step hides
   * Continue — the caller renders its own create/save action there so panel
   * testids (e.g. {@code developer-ct-create-save}) keep working.
   */
  canAdvance: boolean;
  busy: boolean;
  /** Caller-rendered alert/notice blocks (keeps panel error/notice testids). */
  alerts?: React.ReactNode;
  /** Current step body. */
  children: React.ReactNode;
}

/**
 * Shared create-flow wizard shell (#7493, parent #1690).
 *
 * Composition over existing create panels — not a new editor. Callers keep
 * every panel-specific field/action testid, so existing Playwright surfaces
 * only gain one step-navigation click. Progressive disclosure: each step
 * shows one concern (identity first, details/confirm last) instead of the
 * full form at once. Escape exits the wizard while idle, mirroring the
 * developer Escape-cancel convention (#7344).
 */
export function DeveloperCreateWizardShell({
  testIdPrefix,
  title,
  titleTestId,
  exitLabel,
  exitTestId,
  exitAriaLabel,
  onExit,
  steps,
  stepIndex,
  onStepChange,
  canAdvance,
  busy,
  alerts,
  children,
}: DeveloperCreateWizardShellProps): React.ReactElement {
  const total = steps.length;
  const clamped = Math.min(Math.max(stepIndex, 0), Math.max(total - 1, 0));
  const isLast = clamped >= total - 1;
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  // Keep keyboard users inside the wizard across step transitions: the
  // Continue button unmounts on advance, so without a focus target focus
  // falls to <body> and Escape no longer reaches the shell handler.
  useEffect(() => {
    headingRef.current?.focus();
  }, [clamped]);

  function goTo(index: number): void {
    if (busy) {
      return;
    }
    if (index < 0 || index >= total || index === clamped) {
      return;
    }
    // Forward jumps stay gated behind Continue; backward jumps are free.
    if (index > clamped) {
      return;
    }
    onStepChange(index);
  }

  function handleKeyDown(e: React.KeyboardEvent): void {
    if (e.key === "Escape" && !busy) {
      e.stopPropagation();
      onExit();
    }
  }

  return (
    <div data-testid={`${testIdPrefix}-wizard`} onKeyDown={handleKeyDown}>
      <button
        type="button"
        onClick={onExit}
        data-testid={exitTestId}
        aria-label={exitAriaLabel}
        disabled={busy}
        style={backButton}
      >
        ← {exitLabel}
      </button>

      {alerts}

      <header style={{ marginBottom: "12px" }}>
        <h2
          style={{ margin: "0 0 4px" }}
          data-testid={titleTestId}
          ref={headingRef}
          tabIndex={-1}
        >
          {title}
        </h2>
      </header>

      <nav
        aria-label={DEV_MSG.WIZ_STEPS_LABEL}
        data-testid={`${testIdPrefix}-wizard-steps`}
        style={{ marginBottom: "16px" }}
      >
        <ol
          style={{
            listStyle: "none",
            display: "flex",
            gap: "8px",
            margin: 0,
            padding: 0,
            flexWrap: "wrap",
          }}
        >
          {steps.map((step, index) => {
            const isCurrent = index === clamped;
            const isPast = index < clamped;
            return (
              <li key={step.id}>
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-wizard-step-${index}`}
                  aria-current={isCurrent ? "step" : undefined}
                  disabled={busy || (!isPast && !isCurrent)}
                  onClick={() => goTo(index)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: "999px",
                    border: `1px solid ${
                      isCurrent ? catalogColors.accent : catalogColors.softBorder
                    }`,
                    background: isCurrent
                      ? catalogColors.accent
                      : isPast
                        ? catalogColors.surface
                        : "transparent",
                    color: isCurrent ? "#fff" : catalogColors.text,
                    cursor: isPast && !busy ? "pointer" : "default",
                    font: "inherit",
                    fontWeight: isCurrent ? 600 : 400,
                  }}
                >
                  {index + 1}. {step.title}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div>{children}</div>

      <div
        style={{
          display: "flex",
          gap: "8px",
          flexWrap: "wrap",
          marginTop: "4px",
          marginBottom: "16px",
        }}
      >
        {clamped > 0 ? (
          <button
            type="button"
            data-testid={`${testIdPrefix}-wizard-prev`}
            disabled={busy}
            onClick={() => goTo(clamped - 1)}
            style={{
              padding: "8px 16px",
              background: "transparent",
              border: `1px solid ${catalogColors.softBorder}`,
              borderRadius: "4px",
              cursor: busy ? "not-allowed" : "pointer",
            }}
          >
            {DEV_MSG.WIZ_BACK_STEP}
          </button>
        ) : null}
        {!isLast ? (
          <button
            type="button"
            data-testid={`${testIdPrefix}-wizard-next`}
            disabled={busy || !canAdvance}
            onClick={() => {
              if (!busy && canAdvance) {
                onStepChange(clamped + 1);
              }
            }}
            style={{
              padding: "8px 16px",
              background:
                !busy && canAdvance
                  ? catalogColors.accent
                  : catalogColors.disabled,
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: !busy && canAdvance ? "pointer" : "not-allowed",
            }}
          >
            {DEV_MSG.WIZ_CONTINUE}
          </button>
        ) : null}
      </div>
    </div>
  );
}
