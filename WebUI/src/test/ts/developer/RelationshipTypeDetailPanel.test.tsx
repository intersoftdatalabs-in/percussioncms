/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as relationshipTypesApi from "../../../main/ts/api/developer/relationshipTypesApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { RelationshipTypeDetailPanel } from "../../../main/ts/developer/RelationshipTypeDetailPanel";

vi.mock("../../../main/ts/api/developer/relationshipTypesApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/relationshipTypesApi")
  >();
  return {
    ...actual,
    listRelationshipTypes: vi.fn(),
    getRelationshipTypeDetail: vi.fn(),
    createRelationshipType: vi.fn(),
    updateRelationshipType: vi.fn(),
    deleteRelationshipType: vi.fn(),
  };
});

const getRelationshipTypeDetail = relationshipTypesApi.getRelationshipTypeDetail as ReturnType<
  typeof vi.fn
>;
const createRelationshipType = relationshipTypesApi.createRelationshipType as ReturnType<
  typeof vi.fn
>;
const updateRelationshipType = relationshipTypesApi.updateRelationshipType as ReturnType<
  typeof vi.fn
>;
const deleteRelationshipType = relationshipTypesApi.deleteRelationshipType as ReturnType<
  typeof vi.fn
>;

const sampleDetail = {
  name: "ActiveAssembly",
  label: "Active Assembly",
  category: "rs_activeassembly",
  categoryLabel: "Active Assembly",
  type: "system",
  systemType: true,
  userType: false,
  description: "AA relationship",
  allowCloning: true,
  useOwnerRevision: true,
  useDependentRevision: false,
  effects: [
    {
      name: "sys_PublishRequired",
      activationEndPoint: "owner",
      extensionRef: "Java/global/percussion/relationship/sys_PublishRequired",
    },
  ],
  systemProperties: [{ name: "rs_useownerrevision", value: "yes" }],
  userProperties: [{ name: "slotid", value: "0" }],
  designGaps: [{ code: "RT_GAP_A", message: "gap-a" }],
};

const sampleUserDetail = {
  name: "MyUserRel",
  label: "My User Rel",
  category: "rs_generic",
  categoryLabel: "Generic",
  type: "user",
  systemType: false,
  userType: true,
  description: "user type",
  allowCloning: false,
  useOwnerRevision: false,
  useDependentRevision: false,
  effects: [],
  systemProperties: [],
  userProperties: [],
  cloneOverrides: [],
  designGaps: [{ code: "RT_GAP_USER", message: "gap-user" }],
};

describe("RelationshipTypeDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getRelationshipTypeDetail.mockReset();
    createRelationshipType.mockReset();
    updateRelationshipType.mockReset();
    deleteRelationshipType.mockReset();
  });

  it("loads system detail as read-only (no save/delete)", async () => {
    getRelationshipTypeDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<RelationshipTypeDetailPanel idOrName="ActiveAssembly" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-rt-detail-title").textContent).toContain(
      "Active Assembly",
    );
    expect(screen.getByTestId("developer-rt-system-readonly")).toBeTruthy();
    expect(screen.queryByTestId("developer-rt-save")).toBeNull();
    expect(screen.queryByTestId("developer-rt-delete")).toBeNull();
    expect(screen.getByTestId("developer-rt-label")).toBeDisabled();
    expect(screen.getByTestId("developer-rt-effects-table")).toBeTruthy();
    expect(screen.getByTestId("developer-rt-sysprops-table")).toBeTruthy();
    expect(screen.getByTestId("developer-rt-userprops-table")).toBeTruthy();
    const rtGaps = screen.getByTestId("developer-rt-gaps");
    expect(rtGaps.textContent).toContain("gap-a");
    expect(rtGaps.querySelector('li[data-gap-code="RT_GAP_A"]')).toBeTruthy();
    expect(screen.getByTestId("developer-rt-effect-cond-empty-0")).toBeTruthy();
    expect(screen.queryByTestId("developer-rt-effect-cond-add-0")).toBeNull();
    expect(screen.getByTestId("developer-rt-clone-overrides")).toBeTruthy();
    expect(screen.getByTestId("developer-rt-clone-empty")).toBeTruthy();
    expect(screen.queryByTestId("developer-rt-clone-add")).toBeNull();
    expect(getRelationshipTypeDetail).toHaveBeenCalledWith("ActiveAssembly");
    fireEvent.click(screen.getByTestId("developer-rt-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("creates a user relationship type with category", async () => {
    createRelationshipType.mockResolvedValue(sampleUserDetail);
    const onSaved = vi.fn();
    render(
      <RelationshipTypeDetailPanel
        idOrName={null}
        catalog={[sampleDetail]}
        onBack={() => undefined}
        onSaved={onSaved}
      />,
    );
    expect(screen.getByTestId("developer-rt-detail-title").textContent).toContain(
      DEV_MSG.RT_NEW,
    );
    // Save lives on the behaviors step — the identity step offers Continue,
    // gated on name plus category-or-copyFrom.
    expect(screen.queryByTestId("developer-rt-save")).toBeNull();
    const nextBtn = screen.getByTestId(
      "developer-rt-create-wizard-next",
    ) as HTMLButtonElement;
    expect(nextBtn.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-rt-name"), {
      target: { value: "MyUserRel" },
    });
    expect(nextBtn.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-rt-category"), {
      target: { value: "rs_generic" },
    });
    fireEvent.change(screen.getByTestId("developer-rt-label"), {
      target: { value: "My User Rel" },
    });
    expect(nextBtn.disabled).toBe(false);
    fireEvent.click(nextBtn);
    expect(screen.getByTestId("developer-rt-create-wizard-step-1")).toBeTruthy();
    expect(screen.queryByTestId("developer-rt-create-wizard-next")).toBeNull();
    const saveBtn = screen.getByTestId("developer-rt-save");
    expect(saveBtn).not.toBeDisabled();
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(createRelationshipType).toHaveBeenCalled();
    });
    expect(createRelationshipType.mock.calls[0][0]).toMatchObject({
      name: "MyUserRel",
      category: "rs_generic",
      label: "My User Rel",
    });
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(screen.getByTestId("developer-rt-editor-notice").textContent).toBe(DEV_MSG.RT_SAVED);
  });

  it("walks the wizard: identity then behaviors then back", () => {
    render(
      <RelationshipTypeDetailPanel
        idOrName={null}
        catalog={[sampleDetail]}
        onBack={() => undefined}
      />,
    );
    expect(screen.getByTestId("developer-rt-create-wizard-step-0")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-rt-name"), {
      target: { value: "MyUserRel" },
    });
    fireEvent.change(screen.getByTestId("developer-rt-category"), {
      target: { value: "rs_generic" },
    });
    fireEvent.click(screen.getByTestId("developer-rt-create-wizard-next"));
    expect(screen.getByTestId("developer-rt-create-wizard-step-1")).toBeTruthy();
    expect(screen.getByTestId("developer-rt-clone-overrides")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-rt-create-wizard-prev"));
    expect(screen.getByTestId("developer-rt-create-wizard-step-0")).toBeTruthy();
    expect(screen.getByTestId("developer-rt-name")).toBeTruthy();
  });

  it("disables save until a user relationship type is dirty", async () => {
    getRelationshipTypeDetail.mockResolvedValue(sampleUserDetail);
    render(
      <RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    expect(screen.getByTestId("developer-rt-lock-save")).toBeDisabled();
    fireEvent.change(screen.getByTestId("developer-rt-label"), {
      target: { value: "Changed" },
    });
    expect(screen.getByTestId("developer-rt-lock-save")).not.toBeDisabled();
  });

  it("updates and deletes a user relationship type", async () => {
    getRelationshipTypeDetail.mockResolvedValue(sampleUserDetail);
    updateRelationshipType.mockResolvedValue({
      ...sampleUserDetail,
      label: "Updated",
    });
    deleteRelationshipType.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <RelationshipTypeDetailPanel
        idOrName="MyUserRel"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-lock-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    expect(screen.queryByTestId("developer-rt-system-readonly")).toBeNull();
    expect(screen.getByTestId("developer-rt-lock-save")).toBeDisabled();
    fireEvent.change(screen.getByTestId("developer-rt-label"), {
      target: { value: "Updated" },
    });
    expect(screen.getByTestId("developer-rt-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalledWith(
        "MyUserRel",
        expect.objectContaining({ label: "Updated" }),
      );
    });

    fireEvent.click(screen.getByTestId("developer-rt-delete"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(deleteRelationshipType).toHaveBeenCalledWith("MyUserRel");
    });
    expect(onDeleted).toHaveBeenCalled();
  });

  it("saves effect conditions and execution contexts on a user type", async () => {
    const withEffect = {
      ...sampleUserDetail,
      effects: [
        {
          name: "sys_Literal",
          extensionRef: "Java/global/percussion/generic/sys_Literal",
          activationEndPoint: "owner",
          conditions: [],
          executionContexts: [],
        },
      ],
    };
    getRelationshipTypeDetail.mockResolvedValue(withEffect);
    updateRelationshipType.mockResolvedValue({
      ...withEffect,
      effects: [
        {
          ...withEffect.effects[0],
          conditions: [{ variable: "sys_title", operator: "=", value: "yes" }],
          executionContexts: ["PreConstruction"],
        },
      ],
    });
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-effect-cond-add-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-rt-effect-cond-add-0"));
    fireEvent.change(screen.getByTestId("developer-rt-effect-cond-var-0-0"), {
      target: { value: "sys_title" },
    });
    fireEvent.change(screen.getByTestId("developer-rt-effect-cond-value-0-0"), {
      target: { value: "yes" },
    });
    fireEvent.click(screen.getByTestId("developer-rt-effect-ctx-0-PreConstruction"));
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalled();
    });
    const body = updateRelationshipType.mock.calls[0][1] as {
      effects?: Array<{
        conditions?: Array<{ variable?: string; value?: string }>;
        executionContexts?: string[];
      }>;
    };
    expect(body.effects?.[0]?.conditions?.[0]?.variable).toBe("sys_title");
    expect(body.effects?.[0]?.conditions?.[0]?.value).toBe("yes");
    expect(body.effects?.[0]?.executionContexts).toContain("PreConstruction");
  });

  it("blocks save when an effect condition is incomplete", async () => {
    const withEffect = {
      ...sampleUserDetail,
      effects: [
        {
          name: "sys_Literal",
          extensionRef: "Java/global/percussion/generic/sys_Literal",
          activationEndPoint: "owner",
          conditions: [],
          executionContexts: [],
        },
      ],
    };
    getRelationshipTypeDetail.mockResolvedValue(withEffect);
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-effect-cond-add-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-rt-effect-cond-add-0"));
    fireEvent.change(screen.getByTestId("developer-rt-effect-cond-value-0-0"), {
      target: { value: "yes" },
    });
    expect(screen.getByTestId("developer-rt-effect-incomplete")).toBeTruthy();
    expect(screen.getByTestId("developer-rt-lock-save")).toBeDisabled();
  });

  it("shows empty effects/props sections when detail has none", async () => {
    getRelationshipTypeDetail.mockResolvedValue({
      ...sampleDetail,
      effects: [],
      systemProperties: [],
      userProperties: [],
    });
    render(<RelationshipTypeDetailPanel idOrName="ActiveAssembly" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-effects")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-rt-effects").textContent).toContain(DEV_MSG.RT_NONE);
    expect(screen.getByTestId("developer-rt-sysprops").textContent).toContain(DEV_MSG.RT_NONE);
    expect(screen.getByTestId("developer-rt-userprops").textContent).toContain(DEV_MSG.RT_NONE);
    expect(screen.queryByTestId("developer-rt-effects-table")).toBeNull();
    expect(screen.queryByTestId("developer-rt-sysprops-table")).toBeNull();
    expect(screen.queryByTestId("developer-rt-userprops-table")).toBeNull();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getRelationshipTypeDetail.mockRejectedValue(new SessionRedirectError());
    render(<RelationshipTypeDetailPanel idOrName="ActiveAssembly" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-rt-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-rt-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-rt-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getRelationshipTypeDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<RelationshipTypeDetailPanel idOrName="ActiveAssembly" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-rt-detail-error").textContent).toBe(
      `${DEV_MSG.RT_DETAIL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getRelationshipTypeDetail.mockRejectedValue(new Error("network down"));
    render(<RelationshipTypeDetailPanel idOrName="ActiveAssembly" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-rt-detail-error").textContent).toBe(
      `${DEV_MSG.RT_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-rt-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getRelationshipTypeDetail.mockRejectedValue("boom");
    render(<RelationshipTypeDetailPanel idOrName="ActiveAssembly" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-rt-detail-error").textContent).toBe(
      DEV_MSG.RT_DETAIL_ERROR,
    );
  });

  it("saves cloning field overrides on a user type", async () => {
    getRelationshipTypeDetail.mockResolvedValue(sampleUserDetail);
    updateRelationshipType.mockResolvedValue({
      ...sampleUserDetail,
      cloneOverrides: [
        {
          fieldName: "sys_title",
          extensionRef: "Java/global/percussion/generic/sys_Literal",
          extensionParams: ["cloned"],
        },
      ],
    });
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-clone-add")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-rt-clone-add"));
    fireEvent.change(screen.getByTestId("developer-rt-clone-field-0"), {
      target: { value: "sys_title" },
    });
    fireEvent.change(screen.getByTestId("developer-rt-clone-ext-0"), {
      target: { value: "Java/global/percussion/generic/sys_Literal" },
    });
    fireEvent.change(screen.getByTestId("developer-rt-clone-params-0"), {
      target: { value: "cloned" },
    });
    expect(screen.getByTestId("developer-rt-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalledWith(
        "MyUserRel",
        expect.objectContaining({
          cloneOverrides: [
            {
              fieldName: "sys_title",
              extensionRef: "Java/global/percussion/generic/sys_Literal",
              extensionParams: ["cloned"],
              conditions: [],
              clearConditions: true,
            },
          ],
        }),
      );
    });
  });

  it("clears cloning field overrides with cloneOverrides:[] and ignores JAXB empty bean (#4527)", async () => {
    getRelationshipTypeDetail.mockResolvedValue({
      ...sampleUserDetail,
      cloneOverrides: [
        {
          fieldName: "sys_title",
          extensionRef: "Java/global/percussion/generic/sys_Literal",
          extensionParams: ["cloned"],
        },
      ],
    });
    updateRelationshipType.mockResolvedValue({
      ...sampleUserDetail,
      // JAXB empty collection must not rehydrate a phantom row after clear-save.
      cloneOverrides: {},
    });
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-clone-field-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-rt-clone-remove-0"));
    expect(screen.getByTestId("developer-rt-clone-empty")).toBeTruthy();
    expect(screen.getByTestId("developer-rt-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalledWith(
        "MyUserRel",
        expect.objectContaining({ cloneOverrides: [], clearCloneOverrides: true }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-clone-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-rt-clone-field-0")).toBeNull();
  });

  it("round-trips existing user properties on save (no wipe)", async () => {
    getRelationshipTypeDetail.mockResolvedValue({
      ...sampleUserDetail,
      userProperties: [{ name: "slotid", value: "0" }],
    });
    updateRelationshipType.mockResolvedValue({
      ...sampleUserDetail,
      label: "Updated",
      userProperties: [{ name: "slotid", value: "0" }],
    });
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-userprop-name-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    expect(screen.getByTestId("developer-rt-userprop-name-0")).toHaveValue("slotid");
    expect(screen.getByTestId("developer-rt-userprop-value-0")).toHaveValue("0");
    fireEvent.change(screen.getByTestId("developer-rt-label"), {
      target: { value: "Updated" },
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalledWith(
        "MyUserRel",
        expect.objectContaining({
          userProperties: [{ name: "slotid", value: "0" }],
        }),
      );
    });
  });

  it("saves a new user property on a user type", async () => {
    getRelationshipTypeDetail.mockResolvedValue(sampleUserDetail);
    updateRelationshipType.mockResolvedValue({
      ...sampleUserDetail,
      userProperties: [{ name: "qa_prop", value: "7" }],
    });
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-userprop-add")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    expect(screen.getByTestId("developer-rt-userprop-empty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-rt-userprop-add"));
    fireEvent.change(screen.getByTestId("developer-rt-userprop-name-0"), {
      target: { value: "qa_prop" },
    });
    fireEvent.change(screen.getByTestId("developer-rt-userprop-value-0"), {
      target: { value: "7" },
    });
    expect(screen.getByTestId("developer-rt-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalledWith(
        "MyUserRel",
        expect.objectContaining({
          userProperties: [{ name: "qa_prop", value: "7" }],
        }),
      );
    });
  });

  it("clears user properties with userProperties:[]", async () => {
    getRelationshipTypeDetail.mockResolvedValue({
      ...sampleUserDetail,
      userProperties: [{ name: "slotid", value: "0" }],
    });
    updateRelationshipType.mockResolvedValue({
      ...sampleUserDetail,
      userProperties: [],
    });
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-userprop-name-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-rt-userprop-remove-0"));
    expect(screen.getByTestId("developer-rt-userprop-empty")).toBeTruthy();
    expect(screen.getByTestId("developer-rt-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalledWith(
        "MyUserRel",
        expect.objectContaining({ userProperties: [] }),
      );
    });
    expect(screen.getByTestId("developer-rt-userprop-empty")).toBeTruthy();
    expect(screen.queryByTestId("developer-rt-userprop-name-0")).toBeNull();
  });

  it("blocks save on blank or duplicate user property names", async () => {
    getRelationshipTypeDetail.mockResolvedValue(sampleUserDetail);
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-userprop-add")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-rt-userprop-add"));
    fireEvent.change(screen.getByTestId("developer-rt-userprop-value-0"), {
      target: { value: "7" },
    });
    expect(screen.getByTestId("developer-rt-userprop-incomplete").textContent).toContain(
      DEV_MSG.RT_USER_PROP_INCOMPLETE,
    );
    expect(screen.getByTestId("developer-rt-lock-save")).toBeDisabled();
    fireEvent.change(screen.getByTestId("developer-rt-userprop-name-0"), {
      target: { value: "qa_prop" },
    });
    fireEvent.click(screen.getByTestId("developer-rt-userprop-add"));
    fireEvent.change(screen.getByTestId("developer-rt-userprop-name-1"), {
      target: { value: "qa_prop" },
    });
    expect(screen.getByTestId("developer-rt-userprop-incomplete").textContent).toContain(
      DEV_MSG.RT_USER_PROP_DUP,
    );
    expect(screen.getByTestId("developer-rt-lock-save")).toBeDisabled();
    // Case differs → distinct names server-side (PSPropertySet.equals): editable.
    fireEvent.change(screen.getByTestId("developer-rt-userprop-name-1"), {
      target: { value: "QA_PROP" },
    });
    expect(screen.queryByTestId("developer-rt-userprop-incomplete")).toBeNull();
    expect(screen.getByTestId("developer-rt-lock-save")).not.toBeDisabled();
  });

  it("creates a user type with a user property from the wizard", async () => {
    createRelationshipType.mockResolvedValue({
      ...sampleUserDetail,
      userProperties: [{ name: "qa_new", value: "1" }],
    });
    render(
      <RelationshipTypeDetailPanel
        idOrName={null}
        catalog={[sampleDetail]}
        onBack={() => undefined}
      />,
    );
    fireEvent.change(screen.getByTestId("developer-rt-name"), {
      target: { value: "MyUserRel" },
    });
    fireEvent.change(screen.getByTestId("developer-rt-category"), {
      target: { value: "rs_generic" },
    });
    fireEvent.click(screen.getByTestId("developer-rt-create-wizard-next"));
    expect(screen.getByTestId("developer-rt-userprop-add")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-rt-userprop-add"));
    fireEvent.change(screen.getByTestId("developer-rt-userprop-name-0"), {
      target: { value: "qa_new" },
    });
    fireEvent.change(screen.getByTestId("developer-rt-userprop-value-0"), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByTestId("developer-rt-save"));
    await waitFor(() => {
      expect(createRelationshipType).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "MyUserRel",
          userProperties: [{ name: "qa_new", value: "1" }],
        }),
      );
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
  });

  it("keeps user properties read-only on system types", async () => {
    getRelationshipTypeDetail.mockResolvedValue(sampleDetail);
    render(<RelationshipTypeDetailPanel idOrName="ActiveAssembly" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-userprops-table")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-rt-userprop-add")).toBeNull();
    expect(screen.queryByTestId("developer-rt-userprop-empty")).toBeNull();
    expect(screen.getByTestId("developer-rt-lock-edit")).toBeDisabled();
    expect(screen.getByTestId("developer-rt-lock-save")).toBeDisabled();
  });

  it("saves clone override conditions on a user type", async () => {
    getRelationshipTypeDetail.mockResolvedValue({
      ...sampleUserDetail,
      cloneOverrides: [
        {
          fieldName: "sys_title",
          extensionRef: "Java/global/percussion/generic/sys_Literal",
          extensionParams: ["cloned"],
          conditions: [],
        },
      ],
    });
    updateRelationshipType.mockResolvedValue({
      ...sampleUserDetail,
      cloneOverrides: [
        {
          fieldName: "sys_title",
          extensionRef: "Java/global/percussion/generic/sys_Literal",
          extensionParams: ["cloned"],
          conditions: [{ variable: "sys_title", operator: "=", value: "yes" }],
        },
      ],
    });
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-clone-cond-add-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    expect(screen.getByTestId("developer-rt-clone-cond-empty-0")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-rt-clone-cond-add-0"));
    fireEvent.change(screen.getByTestId("developer-rt-clone-cond-var-0-0"), {
      target: { value: "sys_title" },
    });
    fireEvent.change(screen.getByTestId("developer-rt-clone-cond-value-0-0"), {
      target: { value: "yes" },
    });
    expect(screen.queryByTestId("developer-rt-clone-cond-incomplete")).toBeNull();
    expect(screen.getByTestId("developer-rt-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalledWith(
        "MyUserRel",
        expect.objectContaining({
          cloneOverrides: [
            {
              fieldName: "sys_title",
              extensionRef: "Java/global/percussion/generic/sys_Literal",
              extensionParams: ["cloned"],
              conditions: [{ variable: "sys_title", operator: "=", value: "yes" }],
              clearConditions: false,
            },
          ],
        }),
      );
    });
  });

  it("round-trips clone override boolean connectors on save", async () => {
    getRelationshipTypeDetail.mockResolvedValue({
      ...sampleUserDetail,
      cloneOverrides: [
        {
          fieldName: "sys_title",
          extensionRef: "Java/global/percussion/generic/sys_Literal",
          extensionParams: ["cloned"],
          conditions: [
            { variable: "a", operator: "=", value: "1", booleanOperator: "OR" },
            { variable: "b", operator: "=", value: "2" },
          ],
        },
      ],
    });
    updateRelationshipType.mockResolvedValue(sampleUserDetail);
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-clone-cond-var-0-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    // Touch an unrelated field; the stored OR connector must survive the save.
    fireEvent.change(screen.getByTestId("developer-rt-label"), {
      target: { value: "Relabeled" },
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalledWith(
        "MyUserRel",
        expect.objectContaining({
          cloneOverrides: [
            expect.objectContaining({
              conditions: [
                { variable: "a", operator: "=", value: "1", booleanOperator: "OR" },
                { variable: "b", operator: "=", value: "2", booleanOperator: undefined },
              ],
            }),
          ],
        }),
      );
    });
  });

  it("blocks save when a clone override condition is incomplete", async () => {    getRelationshipTypeDetail.mockResolvedValue(sampleUserDetail);
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-clone-add")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-rt-clone-add"));
    fireEvent.change(screen.getByTestId("developer-rt-clone-field-0"), {
      target: { value: "sys_title" },
    });
    fireEvent.change(screen.getByTestId("developer-rt-clone-ext-0"), {
      target: { value: "Java/global/percussion/generic/sys_Literal" },
    });
    fireEvent.click(screen.getByTestId("developer-rt-clone-cond-add-0"));
    fireEvent.change(screen.getByTestId("developer-rt-clone-cond-value-0-0"), {
      target: { value: "yes" },
    });
    expect(screen.getByTestId("developer-rt-clone-cond-incomplete").textContent).toContain(
      DEV_MSG.RT_CLONE_COND_INCOMPLETE,
    );
    expect(screen.getByTestId("developer-rt-lock-save")).toBeDisabled();
  });

  it("adds a new effect with function params via addEffect", async () => {
    const withEffect = {
      ...sampleUserDetail,
      effects: [
        {
          name: "sys_Literal",
          extensionRef: "Java/global/percussion/generic/sys_Literal",
          activationEndPoint: "owner",
          conditions: [],
          executionContexts: [],
          functionParams: [],
        },
      ],
    };
    getRelationshipTypeDetail.mockResolvedValue(withEffect);
    updateRelationshipType.mockResolvedValue({
      ...withEffect,
      effects: [
        ...withEffect.effects,
        {
          name: "sys_CopyField",
          extensionRef: "Java/global/percussion/generic/sys_CopyField",
          activationEndPoint: "either",
          conditions: [],
          executionContexts: ["PreConstruction"],
          functionParams: ["fn1"],
        },
      ],
    });
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-effect-add")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-rt-effect-add"));
    expect(screen.getByTestId("developer-rt-effect-identity-incomplete")).toBeTruthy();
    expect(screen.getByTestId("developer-rt-lock-save")).toBeDisabled();
    expect(
      screen.getByTestId("developer-rt-effect-ext-1").getAttribute("placeholder"),
    ).toBe(DEV_MSG.RT_EFFECT_EXT_PLACEHOLDER);
    fireEvent.change(screen.getByTestId("developer-rt-effect-ext-1"), {
      target: { value: "Java/global/percussion/generic/sys_CopyField" },
    });
    fireEvent.click(screen.getByTestId("developer-rt-effect-param-add-1"));
    fireEvent.change(screen.getByTestId("developer-rt-effect-param-1-0"), {
      target: { value: "fn1" },
    });
    expect(screen.queryByTestId("developer-rt-effect-identity-incomplete")).toBeNull();
    expect(screen.getByTestId("developer-rt-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalled();
    });
    const body = updateRelationshipType.mock.calls[0][1] as {
      effects?: Array<{
        extensionRef?: string;
        addEffect?: boolean;
        functionParams?: string[];
        removeEffect?: boolean;
      }>;
    };
    expect(body.effects).toHaveLength(2);
    expect(body.effects?.[1]?.extensionRef).toBe(
      "Java/global/percussion/generic/sys_CopyField",
    );
    expect(body.effects?.[1]?.addEffect).toBe(true);
    expect(body.effects?.[1]?.functionParams).toEqual(["fn1"]);
    expect(body.effects?.[0]?.removeEffect).toBeUndefined();
  });

  it("removes and re-adds the same effect in one save with the tombstone first (#7928)", async () => {
    const extRef = "Java/global/percussion/generic/sys_Literal";
    const withEffect = {
      ...sampleUserDetail,
      effects: [
        {
          name: "sys_Literal",
          extensionRef: extRef,
          activationEndPoint: "owner",
          conditions: [],
          executionContexts: [],
          functionParams: [],
        },
      ],
    };
    getRelationshipTypeDetail.mockResolvedValue(withEffect);
    updateRelationshipType.mockResolvedValue(withEffect);
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-effect-remove-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    // Remove the persisted row, then re-add the same extension ref in session.
    fireEvent.click(screen.getByTestId("developer-rt-effect-remove-0"));
    fireEvent.click(screen.getByTestId("developer-rt-effect-add"));
    fireEvent.change(screen.getByTestId("developer-rt-effect-ext-0"), {
      target: { value: extRef },
    });
    expect(screen.getByTestId("developer-rt-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalled();
    });
    const body = updateRelationshipType.mock.calls[0][1] as {
      effects?: Array<{
        extensionRef?: string;
        name?: string;
        addEffect?: boolean;
        removeEffect?: boolean;
      }>;
    };
    expect(body.effects).toHaveLength(2);
    // Tombstone first so the server deletes before the re-add (#7928).
    expect(body.effects?.[0]).toMatchObject({
      extensionRef: extRef,
      removeEffect: true,
    });
    expect(body.effects?.[0]?.addEffect).toBeUndefined();
    expect(body.effects?.[1]).toMatchObject({ extensionRef: extRef, addEffect: true });
    expect(body.effects?.[1]?.removeEffect).toBeUndefined();
  });

  it("removes an existing effect via removeEffect tombstone", async () => {
    const withEffect = {
      ...sampleUserDetail,
      effects: [
        {
          name: "sys_Literal",
          extensionRef: "Java/global/percussion/generic/sys_Literal",
          activationEndPoint: "owner",
          conditions: [],
          executionContexts: [],
          functionParams: [],
        },
      ],
    };
    getRelationshipTypeDetail.mockResolvedValue(withEffect);
    updateRelationshipType.mockResolvedValue({ ...sampleUserDetail, effects: [] });
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-effect-remove-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-rt-effect-remove-0"));
    expect(screen.queryByTestId("developer-rt-effects-table")).toBeNull();
    expect(screen.getByTestId("developer-rt-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalledWith(
        "MyUserRel",
        expect.objectContaining({
          effects: [
            {
              extensionRef: "Java/global/percussion/generic/sys_Literal",
              name: "sys_Literal",
              removeEffect: true,
            },
          ],
        }),
      );
    });
  });
  it("gates fields behind Edit, opens lock toast, and discards edits on Cancel (#8045)", async () => {
    getRelationshipTypeDetail.mockResolvedValue(sampleUserDetail);
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-rt-label")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    expect(screen.getByTestId("developer-rt-label")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-rt-lock-icon"));
    expect(screen.getByTestId("developer-rt-lock-toast")).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-rt-label"), {
      target: { value: "Temporary Edit" },
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-cancel"));
    expect(screen.getByTestId("developer-rt-label")).toHaveValue("My User Rel");
    expect(screen.getByTestId("developer-rt-label")).toBeDisabled();
  });

  it("handles 409 lock conflict on Save and allows Retry (#8045)", async () => {
    getRelationshipTypeDetail.mockResolvedValue(sampleUserDetail);
    updateRelationshipType
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "bob" } })
      .mockResolvedValueOnce({ ...sampleUserDetail, label: "After Retry" });

    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-rt-label"), {
      target: { value: "After Retry" },
    });
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-lock-retry")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-rt-lock-edit")).toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-rt-lock-retry"));
    expect(screen.getByTestId("developer-rt-label")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-rt-lock-save"));
    await waitFor(() => {
      expect(updateRelationshipType).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByTestId("developer-rt-label")).toBeDisabled();
  });

  it("pins client-only localEditMode: /services/relationshiptypes has no lock endpoint (#9072)", async () => {
    getRelationshipTypeDetail.mockResolvedValue(sampleUserDetail);
    render(<RelationshipTypeDetailPanel idOrName="MyUserRel" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-rt-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_UNLOCKED_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-rt-lock-edit"));
    expect(screen.getByTestId("developer-rt-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_LOCAL_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-rt-lock-icon"));
    expect(screen.getByTestId("developer-rt-lock-toast").textContent).toContain(
      DEV_MSG.LOCK_TOAST_LOCAL_TITLE,
    );
  });
});
