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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WidgetAssetBinaryControl } from "../../../main/ts/assembly/WidgetAssetBinaryControl";
import type { ResolvedWidgetAssetBinary } from "../../../main/ts/assembly/widgetAssetBinary";
import { MAX_WIDGET_ASSET_BINARY_BYTES } from "../../../main/ts/assembly/widgetAssetBinary";

const imageAsset: ResolvedWidgetAssetBinary = {
  assetId: "77-101-5",
  checkoutUser: "Admin",
  binaryFields: [{ name: "img", label: "Hero image", kind: "image" }],
};

function png(name = "hero.png"): File {
  return new File(["png-bytes"], name, { type: "image/png" });
}

describe("WidgetAssetBinaryControl (#9197)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("uploads a local widget asset image inline and notifies the canvas", async () => {
    const resolveBinary = vi.fn().mockResolvedValue(imageAsset);
    const uploadBinary = vi.fn().mockResolvedValue({ present: true });
    const onUploaded = vi.fn();
    render(
      <WidgetAssetBinaryControl
        regionName="Main"
        widgetIndex={0}
        assetScope="local"
        currentUser="Admin"
        resolveBinary={resolveBinary}
        uploadBinary={uploadBinary}
        onUploaded={onUploaded}
      />,
    );

    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-binary-Main-0"));
    const input = (await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-0-input-img",
    )) as HTMLInputElement;
    expect(input.getAttribute("accept")).toBe("image/*");
    expect(input.getAttribute("data-kind")).toBe("image");

    const file = png();
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(uploadBinary).toHaveBeenCalledWith("77-101-5", "img", file);
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-binary-Main-0-notice")
          .textContent,
      ).toMatch(/updated/i);
    });
    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByTestId("assembly-region-widget-asset-binary-Main-0-shared-warning"),
    ).toBeNull();
  });

  it("warns before mutating a shared asset and offers detach or continue", async () => {
    const resolveBinary = vi.fn().mockResolvedValue(imageAsset);
    const uploadBinary = vi.fn().mockResolvedValue({ present: true });
    const onDetach = vi.fn();
    const onUploaded = vi.fn();
    render(
      <WidgetAssetBinaryControl
        regionName="Main"
        widgetIndex={1}
        assetScope="shared"
        currentUser="Admin"
        resolveBinary={resolveBinary}
        uploadBinary={uploadBinary}
        onDetach={onDetach}
        onUploaded={onUploaded}
      />,
    );

    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-binary-Main-1"));
    const input = (await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-1-input-img",
    )) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [png()] } });

    const warning = await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-1-shared-warning",
    );
    expect(warning.textContent).toMatch(/used elsewhere/i);
    expect(uploadBinary).not.toHaveBeenCalled();

    // Detach link closes the upload panel and invokes the existing detach flow.
    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-binary-Main-1-detach"));
    expect(onDetach).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("assembly-region-widget-asset-binary-Main-1-panel")).toBeNull();

    // Reopen and continue to the shared asset after the warning.
    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-binary-Main-1"));
    const secondInput = (await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-1-input-img",
    )) as HTMLInputElement;
    const secondFile = png("replacement.png");
    fireEvent.change(secondInput, { target: { files: [secondFile] } });
    await screen.findByTestId("assembly-region-widget-asset-binary-Main-1-shared-warning");
    expect(uploadBinary).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-binary-Main-1-continue"),
    );
    await waitFor(() => {
      expect(uploadBinary).toHaveBeenCalledWith("77-101-5", "img", secondFile);
    });
    expect(onUploaded).toHaveBeenCalledTimes(1);
  });

  it("surfaces validation failures and server errors inline without state loss", async () => {
    const resolveBinary = vi.fn().mockResolvedValue(imageAsset);
    const uploadBinary = vi
      .fn()
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: null })
      .mockResolvedValueOnce({ present: true });
    const onUploaded = vi.fn();
    render(
      <WidgetAssetBinaryControl
        regionName="Main"
        widgetIndex={0}
        assetScope="local"
        currentUser="Admin"
        resolveBinary={resolveBinary}
        uploadBinary={uploadBinary}
        onUploaded={onUploaded}
      />,
    );
    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-binary-Main-0"));
    const input = (await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-0-input-img",
    )) as HTMLInputElement;

    fireEvent.change(input, {
      target: {
        files: [new File(["text"], "notes.txt", { type: "text/plain" })],
      },
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-binary-Main-0-error")
          .textContent,
      ).toMatch(/image could not be uploaded/i);
    });
    expect(uploadBinary).not.toHaveBeenCalled();

    const huge = {
      name: "huge.png",
      size: MAX_WIDGET_ASSET_BINARY_BYTES + 1,
      type: "image/png",
    } as File;
    fireEvent.change(input, { target: { files: [huge] } });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-binary-Main-0-error")
          .textContent,
      ).toMatch(/too large/i);
    });
    expect(uploadBinary).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { files: [png("conflict.png")] } });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-binary-Main-0-error")
          .textContent,
      ).toMatch(/not replaced/i);
    });
    expect(onUploaded).not.toHaveBeenCalled();
    // The panel and input remain mounted after the failure (page state intact).
    expect(
      screen.getByTestId("assembly-region-widget-asset-binary-Main-0-input-img"),
    ).toBeTruthy();

    fireEvent.change(input, { target: { files: [png("retry.png")] } });
    await waitFor(() => {
      expect(uploadBinary).toHaveBeenCalledTimes(2);
    });
    expect(onUploaded).toHaveBeenCalledTimes(1);
  });

  it("shows the lock owner when the asset is checked out to another user", async () => {
    const resolveBinary = vi.fn().mockResolvedValue({
      ...imageAsset,
      checkoutUser: "OtherAuthor",
    });
    render(
      <WidgetAssetBinaryControl
        regionName="Main"
        widgetIndex={0}
        assetScope="local"
        currentUser="Admin"
        resolveBinary={resolveBinary}
        uploadBinary={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-binary-Main-0"));
    const locked = await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-0-locked",
    );
    expect(locked.textContent).toMatch(/OtherAuthor/);
    expect(
      screen.queryByTestId("assembly-region-widget-asset-binary-Main-0-input-img"),
    ).toBeNull();
  });

  it("respects the page lock without resolving the asset", async () => {
    const resolveBinary = vi.fn().mockResolvedValue(imageAsset);
    render(
      <WidgetAssetBinaryControl
        regionName="Main"
        widgetIndex={0}
        assetScope="local"
        currentUser="Admin"
        pageLockOwner="OtherAuthor"
        resolveBinary={resolveBinary}
        uploadBinary={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-binary-Main-0"));
    expect(
      (await screen.findByTestId("assembly-region-widget-asset-binary-Main-0-locked"))
        .textContent,
    ).toMatch(/OtherAuthor/);
    expect(resolveBinary).not.toHaveBeenCalled();
  });

  it("reports an asset with no binary field and resolution failures", async () => {
    const { unmount } = render(
      <WidgetAssetBinaryControl
        regionName="Main"
        widgetIndex={0}
        assetScope="local"
        resolveBinary={vi.fn().mockResolvedValue({ ...imageAsset, binaryFields: [] })}
        uploadBinary={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-binary-Main-0"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-binary-Main-0-error")
          .textContent,
      ).toMatch(/no image or file field/i);
    });
    unmount();

    render(
      <WidgetAssetBinaryControl
        regionName="Main"
        widgetIndex={0}
        assetScope="local"
        resolveBinary={vi.fn().mockRejectedValue(new Error("boom"))}
        uploadBinary={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-binary-Main-0"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-binary-Main-0-error")
          .textContent,
      ).toMatch(/could not load this widget asset/i);
    });
  });
});
