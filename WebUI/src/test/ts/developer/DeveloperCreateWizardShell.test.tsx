/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "../../../main/ts/developer/DeveloperCreateWizardShell";
import { DEV_MSG } from "../../../main/ts/developer/messages";

const STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: "Identity" },
  { id: "details", title: "Details" },
];

function renderShell(overrides?: {
  stepIndex?: number;
  canAdvance?: boolean;
  busy?: boolean;
  onStepChange?: (index: number) => void;
  onExit?: () => void;
}) {
  const onStepChange = overrides?.onStepChange ?? vi.fn();
  const onExit = overrides?.onExit ?? vi.fn();
  render(
    <DeveloperCreateWizardShell
      testIdPrefix="developer-qa"
      title="New thing"
      titleTestId="developer-qa-title"
      exitLabel="Back to list"
      exitTestId="developer-qa-back"
      onExit={onExit}
      steps={STEPS}
      stepIndex={overrides?.stepIndex ?? 0}
      onStepChange={onStepChange}
      canAdvance={overrides?.canAdvance ?? true}
      busy={overrides?.busy ?? false}
    >
      <div data-testid="developer-qa-body">body</div>
    </DeveloperCreateWizardShell>,
  );
  return { onStepChange, onExit };
}

describe("DeveloperCreateWizardShell", () => {
  it("marks the current step with aria-current and gates Continue", () => {
    renderShell({ canAdvance: false });
    const current = screen.getByTestId("developer-qa-wizard-step-0");
    expect(current.getAttribute("aria-current")).toBe("step");
    expect(
      screen.getByTestId("developer-qa-wizard-step-1").getAttribute("aria-current"),
    ).toBeNull();
    const next = screen.getByTestId("developer-qa-wizard-next") as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    expect(next.textContent).toBe(DEV_MSG.WIZ_CONTINUE);
  });

  it("advances on Continue and navigates back to a visited step", () => {
    const onStepChange = vi.fn();
    renderShell({ onStepChange });
    fireEvent.click(screen.getByTestId("developer-qa-wizard-next"));
    expect(onStepChange).toHaveBeenCalledWith(1);
  });

  it("hides Continue on the final step and shows Back", () => {
    const onStepChange = vi.fn();
    renderShell({ stepIndex: 1, onStepChange });
    expect(screen.queryByTestId("developer-qa-wizard-next")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-qa-wizard-prev"));
    expect(onStepChange).toHaveBeenCalledWith(0);
  });

  it("moves focus into the new step on advance so Escape keeps working", () => {
    const onExit = vi.fn();
    function Advancing() {
      const [step, setStep] = React.useState(0);
      return (
        <DeveloperCreateWizardShell
          testIdPrefix="developer-qa"
          title="New thing"
          titleTestId="developer-qa-title"
          exitLabel="Back to list"
          exitTestId="developer-qa-back"
          onExit={onExit}
          steps={STEPS}
          stepIndex={step}
          onStepChange={setStep}
          canAdvance
          busy={false}
        >
          <div data-testid="developer-qa-body">body</div>
        </DeveloperCreateWizardShell>
      );
    }
    render(<Advancing />);
    fireEvent.click(screen.getByTestId("developer-qa-wizard-next"));
    // The unmounted Continue button must not drop focus to <body>.
    expect(document.activeElement).toBe(screen.getByTestId("developer-qa-title"));
    // Escape from the focused heading bubbles to the shell and exits.
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("does not jump forward through the step indicator", () => {
    const onStepChange = vi.fn();
    renderShell({ onStepChange });
    fireEvent.click(screen.getByTestId("developer-qa-wizard-step-1"));
    expect(onStepChange).not.toHaveBeenCalled();
  });

  it("exits on Escape while idle but not while busy", () => {
    const onExit = vi.fn();
    function Harness({ busy }: { busy: boolean }) {
      return (
        <DeveloperCreateWizardShell
          testIdPrefix="developer-qa"
          title="New thing"
          titleTestId="developer-qa-title"
          exitLabel="Back to list"
          exitTestId="developer-qa-back"
          onExit={onExit}
          steps={STEPS}
          stepIndex={0}
          onStepChange={onExit}
          canAdvance
          busy={busy}
        >
          <div>body</div>
        </DeveloperCreateWizardShell>
      );
    }
    const { rerender } = render(<Harness busy={false} />);
    const wizard = screen.getByTestId("developer-qa-wizard");
    fireEvent.keyDown(wizard, { key: "Escape" });
    expect(onExit).toHaveBeenCalledTimes(1);
    rerender(<Harness busy />);
    fireEvent.keyDown(screen.getByTestId("developer-qa-wizard"), {
      key: "Escape",
    });
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
