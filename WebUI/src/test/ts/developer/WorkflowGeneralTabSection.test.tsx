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

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkflowDef } from "../../../main/ts/api/developer/types";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { WorkflowGeneralTabSection } from "../../../main/ts/developer/WorkflowGeneralTabSection";

vi.mock("../../../main/ts/developer/WorkflowMetadataSection", () => ({
  WorkflowMetadataSection: (props: {
    name: string;
    detail: { workflowName?: string; defaultWorkflow?: boolean };
    inflight: { current: boolean };
    onDefaultUpdated: (workflowName: string) => void;
    onDefaultChanged?: (workflowName: string) => void;
  }) => (
    <div
      data-testid="stub-metadata"
      data-name={props.name}
      data-detail-name={props.detail.workflowName ?? ""}
      data-inflight={String(props.inflight.current)}
    >
      <button
        type="button"
        data-testid="stub-default-updated"
        onClick={() => props.onDefaultUpdated("default-updated")}
      />
      <button
        type="button"
        data-testid="stub-default-changed"
        onClick={() => props.onDefaultChanged?.("default-changed")}
      />
    </div>
  ),
}));

vi.mock("../../../main/ts/developer/WorkflowDescriptionSection", () => ({
  WorkflowDescriptionSection: (props: {
    name: string;
    detailName: string;
    initialDescription: string;
    fieldsLocked?: boolean;
    toolbarBusy?: boolean;
    cancelToken?: number;
    inflight: { current: boolean };
    onDescriptionUpdated: (workflowName: string | undefined, description: string) => void;
    onDirtyChange?: (dirty: boolean) => void;
    saveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
  }) => (
    <div
      data-testid="stub-description"
      data-name={props.name}
      data-detail-name={props.detailName}
      data-initial={props.initialDescription}
      data-fields-locked={String(!!props.fieldsLocked)}
      data-toolbar-busy={String(!!props.toolbarBusy)}
      data-cancel-token={String(props.cancelToken ?? 0)}
      data-inflight={String(props.inflight.current)}
    >
      <button
        type="button"
        data-testid="stub-desc-updated"
        onClick={() => props.onDescriptionUpdated("renamed-wf", "updated-desc")}
      />
      <button
        type="button"
        data-testid="stub-desc-dirty"
        onClick={() => props.onDirtyChange?.(true)}
      />
      <button
        type="button"
        data-testid="stub-desc-save"
        onClick={() => void props.saveRef?.current?.()}
      />
    </div>
  ),
}));

vi.mock("../../../main/ts/developer/WorkflowRenameSection", () => ({
  WorkflowRenameSection: (props: {
    name: string;
    detailName: string;
    defaultWorkflow?: boolean;
    fieldsLocked?: boolean;
    cancelToken?: number;
    inflight: { current: boolean };
    onRenamedSuccess: (previousName: string, newName: string) => void;
  }) => (
    <div
      data-testid="stub-rename"
      data-name={props.name}
      data-detail-name={props.detailName}
      data-default-workflow={String(!!props.defaultWorkflow)}
      data-fields-locked={String(!!props.fieldsLocked)}
      data-cancel-token={String(props.cancelToken ?? 0)}
      data-inflight={String(props.inflight.current)}
    >
      <button
        type="button"
        data-testid="stub-renamed"
        onClick={() => props.onRenamedSuccess("old-name", "new-name")}
      />
    </div>
  ),
}));

vi.mock("../../../main/ts/developer/WorkflowContentTypesSection", () => ({
  WorkflowContentTypesSection: (props: {
    name: string;
    fieldsLocked?: boolean;
    toolbarBusy?: boolean;
    cancelToken?: number;
    onDirtyChange?: (dirty: boolean) => void;
    onBusyChange?: (busy: boolean) => void;
    saveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
  }) => (
    <div
      data-testid="stub-content-types"
      data-name={props.name}
      data-fields-locked={String(!!props.fieldsLocked)}
      data-toolbar-busy={String(!!props.toolbarBusy)}
      data-cancel-token={String(props.cancelToken ?? 0)}
    >
      <button
        type="button"
        data-testid="stub-ct-dirty"
        onClick={() => props.onDirtyChange?.(true)}
      />
      <button
        type="button"
        data-testid="stub-ct-busy"
        onClick={() => props.onBusyChange?.(true)}
      />
      <button
        type="button"
        data-testid="stub-ct-save"
        onClick={() => void props.saveRef?.current?.()}
      />
    </div>
  ),
}));

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

const sampleDetail: WorkflowDef = {
  workflowName: "Nightly QA",
  workflowDescription: "QA description",
  defaultWorkflow: false,
  stagingRoleNames: "Editor",
  designGaps: [
    { code: "WF_GAP_A", message: "gap-a" },
    { code: "WF_GAP_B", message: "gap-b" },
  ],
};

type SectionProps = React.ComponentProps<typeof WorkflowGeneralTabSection>;

function renderSection(overrides?: Partial<SectionProps>) {
  const descriptionSave = vi.fn(async () => undefined);
  const ctSave = vi.fn(async () => undefined);
  const props: SectionProps = {
    name: "Nightly QA",
    detail: sampleDetail,
    fieldsLocked: false,
    toolbarBusy: false,
    cancelToken: 3,
    inflight: { current: true },
    deleteBusy: false,
    deleteError: null,
    onRequestDelete: vi.fn(),
    onDefaultUpdated: vi.fn(),
    onDefaultChanged: vi.fn(),
    onDescriptionUpdated: vi.fn(),
    onRenamedSuccess: vi.fn(),
    onDescriptionDirtyChange: vi.fn(),
    descriptionSaveRef: { current: descriptionSave },
    onCtDirtyChange: vi.fn(),
    onCtBusyChange: vi.fn(),
    ctSaveRef: { current: ctSave },
    ...overrides,
  };
  const result = render(<WorkflowGeneralTabSection {...props} />);
  return { ...result, props, descriptionSave, ctSave };
}

describe("WorkflowGeneralTabSection", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("wires metadata, description, rename, content types, delete, and design gaps", () => {
    const { props, descriptionSave, ctSave } = renderSection();
    const metadata = screen.getByTestId("stub-metadata");
    expect(metadata.getAttribute("data-name")).toBe("Nightly QA");
    expect(metadata.getAttribute("data-detail-name")).toBe("Nightly QA");
    expect(metadata.getAttribute("data-inflight")).toBe("true");

    const description = screen.getByTestId("stub-description");
    expect(description.getAttribute("data-name")).toBe("Nightly QA");
    expect(description.getAttribute("data-detail-name")).toBe("Nightly QA");
    expect(description.getAttribute("data-initial")).toBe("QA description");
    expect(description.getAttribute("data-fields-locked")).toBe("false");
    expect(description.getAttribute("data-toolbar-busy")).toBe("false");
    expect(description.getAttribute("data-cancel-token")).toBe("3");
    expect(description.getAttribute("data-inflight")).toBe("true");

    const rename = screen.getByTestId("stub-rename");
    expect(rename.getAttribute("data-name")).toBe("Nightly QA");
    expect(rename.getAttribute("data-detail-name")).toBe("Nightly QA");
    expect(rename.getAttribute("data-default-workflow")).toBe("false");
    expect(rename.getAttribute("data-fields-locked")).toBe("false");
    expect(rename.getAttribute("data-cancel-token")).toBe("3");
    expect(rename.getAttribute("data-inflight")).toBe("true");

    const contentTypes = screen.getByTestId("stub-content-types");
    expect(contentTypes.getAttribute("data-name")).toBe("Nightly QA");
    expect(contentTypes.getAttribute("data-fields-locked")).toBe("false");
    expect(contentTypes.getAttribute("data-toolbar-busy")).toBe("false");
    expect(contentTypes.getAttribute("data-cancel-token")).toBe("3");

    fireEvent.click(screen.getByTestId("stub-default-updated"));
    expect(props.onDefaultUpdated).toHaveBeenCalledWith("default-updated");
    fireEvent.click(screen.getByTestId("stub-default-changed"));
    expect(props.onDefaultChanged).toHaveBeenCalledWith("default-changed");
    fireEvent.click(screen.getByTestId("stub-desc-updated"));
    expect(props.onDescriptionUpdated).toHaveBeenCalledWith("renamed-wf", "updated-desc");
    fireEvent.click(screen.getByTestId("stub-desc-dirty"));
    expect(props.onDescriptionDirtyChange).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByTestId("stub-desc-save"));
    expect(descriptionSave).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("stub-renamed"));
    expect(props.onRenamedSuccess).toHaveBeenCalledWith("old-name", "new-name");
    fireEvent.click(screen.getByTestId("stub-ct-dirty"));
    expect(props.onCtDirtyChange).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByTestId("stub-ct-busy"));
    expect(props.onCtBusyChange).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByTestId("stub-ct-save"));
    expect(ctSave).toHaveBeenCalledTimes(1);

    const deleteButton = screen.getByTestId("developer-wf-delete");
    expect(deleteButton.textContent).toBe(DEV_MSG.WF_DETAIL_DELETE);
    expect(deleteButton.getAttribute("aria-label")).toBe(DEV_MSG.WF_DETAIL_DELETE);
    expect(deleteButton).not.toBeDisabled();
    fireEvent.click(deleteButton);
    expect(props.onRequestDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("developer-wf-delete-error")).toBeNull();

    const gaps = screen.getByTestId("developer-wf-gaps");
    const gapItems = gaps.querySelectorAll("li");
    expect(gapItems).toHaveLength(2);
    expect(gapItems[0].textContent).toBe("gap-a");
    expect(gapItems[0].getAttribute("data-gap-code")).toBe("WF_GAP_A");
    expect(gapItems[1].textContent).toBe("gap-b");
    expect(gapItems[1].getAttribute("data-gap-code")).toBe("WF_GAP_B");
  });

  it("falls back to name and the default design gap when detail fields are missing", () => {
    const { rerender, props } = renderSection({
      name: "Fallback Name",
      detail: { workflowName: "", defaultWorkflow: true },
    });
    expect(screen.getByTestId("stub-description").getAttribute("data-detail-name")).toBe(
      "Fallback Name",
    );
    expect(screen.getByTestId("stub-description").getAttribute("data-initial")).toBe("");
    expect(screen.getByTestId("stub-rename").getAttribute("data-detail-name")).toBe(
      "Fallback Name",
    );
    expect(screen.getByTestId("stub-rename").getAttribute("data-default-workflow")).toBe(
      "true",
    );
    let gapItems = screen.getByTestId("developer-wf-gaps").querySelectorAll("li");
    expect(gapItems).toHaveLength(1);
    expect(gapItems[0].textContent).toBe(DEV_MSG.WF_GAP_GRAPH);
    expect(gapItems[0].getAttribute("data-gap-code")).toBe("WF_GRAPH_ONLY");

    rerender(
      <WorkflowGeneralTabSection
        {...props}
        detail={{ ...props.detail, designGaps: [] }}
      />,
    );
    gapItems = screen.getByTestId("developer-wf-gaps").querySelectorAll("li");
    expect(gapItems).toHaveLength(1);
    expect(gapItems[0].textContent).toBe(DEV_MSG.WF_GAP_GRAPH);

    rerender(
      <WorkflowGeneralTabSection
        {...props}
        detail={{
          workflowName: "Server Name",
          designGaps: [{ code: "WF_CUSTOM", message: "custom gap" }],
        }}
      />,
    );
    expect(screen.getByTestId("stub-description").getAttribute("data-detail-name")).toBe(
      "Server Name",
    );
    expect(screen.getByTestId("stub-rename").getAttribute("data-detail-name")).toBe(
      "Server Name",
    );
    gapItems = screen.getByTestId("developer-wf-gaps").querySelectorAll("li");
    expect(gapItems).toHaveLength(1);
    expect(gapItems[0].textContent).toBe("custom gap");
    expect(gapItems[0].getAttribute("data-gap-code")).toBe("WF_CUSTOM");
  });

  it("shows delete errors, disables delete while busy, and forwards lock wiring", () => {
    const { rerender, props } = renderSection({
      deleteError: "Could not delete workflow.",
      deleteBusy: true,
      fieldsLocked: true,
      toolbarBusy: true,
      cancelToken: 7,
    });
    const error = screen.getByTestId("developer-wf-delete-error");
    expect(error.getAttribute("role")).toBe("alert");
    expect(error.textContent).toBe("Could not delete workflow.");
    expect(screen.getByTestId("developer-wf-delete")).toBeDisabled();

    expect(screen.getByTestId("stub-description").getAttribute("data-fields-locked")).toBe(
      "true",
    );
    expect(screen.getByTestId("stub-description").getAttribute("data-toolbar-busy")).toBe(
      "true",
    );
    expect(screen.getByTestId("stub-description").getAttribute("data-cancel-token")).toBe(
      "7",
    );
    expect(screen.getByTestId("stub-rename").getAttribute("data-fields-locked")).toBe(
      "true",
    );
    expect(screen.getByTestId("stub-rename").getAttribute("data-cancel-token")).toBe("7");
    expect(screen.getByTestId("stub-content-types").getAttribute("data-fields-locked")).toBe(
      "true",
    );
    expect(screen.getByTestId("stub-content-types").getAttribute("data-toolbar-busy")).toBe(
      "true",
    );
    expect(screen.getByTestId("stub-content-types").getAttribute("data-cancel-token")).toBe(
      "7",
    );

    rerender(
      <WorkflowGeneralTabSection
        {...props}
        deleteError={null}
        deleteBusy={false}
      />,
    );
    expect(screen.queryByTestId("developer-wf-delete-error")).toBeNull();
    expect(screen.getByTestId("developer-wf-delete")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-wf-delete"));
    expect(props.onRequestDelete).toHaveBeenCalledTimes(1);
  });
});
