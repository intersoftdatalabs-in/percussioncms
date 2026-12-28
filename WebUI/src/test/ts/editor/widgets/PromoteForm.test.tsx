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

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PromoteForm } from "../../../../main/ts/editor/widgets/PromoteForm";

function revisionsSummary() {
  return {
    restorable: true,
    revisions: [
      { revId: 2, lastModifiedDate: "2026-01-01", lastModifier: "admin", status: "Draft" },
    ],
    comments: [],
  };
}

describe("PromoteForm", () => {
  afterEach(() => {
    cleanup();
  });

  it("promotes the selected revision through itemmanagement restore", async () => {
    const promoteRevision = vi.fn().mockResolvedValue(undefined);
    render(
      <PromoteForm
        itemId="42"
        loadRevisions={async () => ({
          restorable: true,
          revisions: [
            { revId: 2, lastModifiedDate: "2026-01-01", lastModifier: "admin", status: "Draft" },
          ],
          comments: [],
        })}
        promoteRevision={promoteRevision}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-select")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(promoteRevision).toHaveBeenCalledWith("42", 2);
    });
    expect(screen.getByTestId("editor-promote-ok")).toBeTruthy();
  });

  it("asks the in-app confirm first and promotes nothing when cancelled (#9369)", async () => {
    const promoteRevision = vi.fn().mockResolvedValue(undefined);
    const confirmPromote = vi.fn().mockReturnValue(false);
    render(
      <PromoteForm
        itemId="42"
        loadRevisions={async () => revisionsSummary()}
        promoteRevision={promoteRevision}
        confirmPromote={confirmPromote}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-select")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(confirmPromote).toHaveBeenCalled();
    });
    expect(String(confirmPromote.mock.calls[0]?.[0] ?? "")).toMatch(/promote/i);
    expect(promoteRevision).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-promote-ok")).toBeNull();
  });

  it("awaits onPromoted before showing success so hosts can refresh (#9369)", async () => {
    const promoteRevision = vi.fn().mockResolvedValue(undefined);
    let releaseRefresh: (() => void) | null = null;
    const onPromoted = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          releaseRefresh = resolve;
        }),
    );
    render(
      <PromoteForm
        itemId="42"
        loadRevisions={async () => revisionsSummary()}
        promoteRevision={promoteRevision}
        onPromoted={onPromoted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-select")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(onPromoted).toHaveBeenCalledWith("42", 2);
    });
    expect(screen.queryByTestId("editor-promote-ok")).toBeNull();
    await act(async () => {
      releaseRefresh?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-ok")).toBeTruthy();
    });
  });

  it("keeps a failed host refresh on the form instead of claiming success (#9369)", async () => {
    const promoteRevision = vi.fn().mockResolvedValue(undefined);
    render(
      <PromoteForm
        itemId="42"
        loadRevisions={async () => revisionsSummary()}
        promoteRevision={promoteRevision}
        onPromoted={async () => {
          throw new Error("refresh failed");
        }}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-select")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-error").textContent).toMatch(
        /refresh failed/,
      );
    });
    expect(screen.queryByTestId("editor-promote-ok")).toBeNull();
  });

  it("drops a stale promote completion after the item switches (#9369)", async () => {
    let resolvePromote: (() => void) | null = null;
    const promoteRevision = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvePromote = resolve;
        }),
    );
    const onPromoted = vi.fn().mockResolvedValue(undefined);
    const view = render(
      <PromoteForm
        itemId="42"
        loadRevisions={async () => revisionsSummary()}
        promoteRevision={promoteRevision}
        onPromoted={onPromoted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-select")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(promoteRevision).toHaveBeenCalledWith("42", 2);
    });
    view.rerender(
      <PromoteForm
        itemId="43"
        loadRevisions={async () => revisionsSummary()}
        promoteRevision={promoteRevision}
        onPromoted={onPromoted}
      />,
    );
    await act(async () => {
      resolvePromote?.();
      await Promise.resolve();
    });
    expect(onPromoted).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-promote-ok")).toBeNull();
  });

  it("invokes the latest promoteRevision after confirmation, not the click-captured one (#9369 Codex P2)", async () => {
    const stalePromote = vi.fn().mockResolvedValue(undefined);
    const latestPromote = vi.fn().mockResolvedValue(undefined);
    const staleOnPromoted = vi.fn().mockResolvedValue(undefined);
    const latestOnPromoted = vi.fn().mockResolvedValue(undefined);
    let resolveConfirm: ((value: boolean) => void) | null = null;
    const confirmPromote = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    const loadRevisions = vi.fn(async () => revisionsSummary());
    const view = render(
      <PromoteForm
        itemId="42"
        loadRevisions={loadRevisions}
        promoteRevision={stalePromote}
        onPromoted={staleOnPromoted}
        confirmPromote={confirmPromote}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-select")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(confirmPromote).toHaveBeenCalled();
    });
    // The host re-renders with fresh callbacks while the confirm is
    // pending (e.g. its busy state changed). The post-confirm invocation
    // must use the latest callbacks, not the click-captured props.
    view.rerender(
      <PromoteForm
        itemId="42"
        loadRevisions={loadRevisions}
        promoteRevision={latestPromote}
        onPromoted={latestOnPromoted}
        confirmPromote={confirmPromote}
      />,
    );
    await act(async () => {
      resolveConfirm?.(true);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(latestPromote).toHaveBeenCalledWith("42", 2);
    });
    expect(stalePromote).not.toHaveBeenCalled();
    expect(latestOnPromoted).toHaveBeenCalledWith("42", 2);
    expect(staleOnPromoted).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-promote-ok")).toBeTruthy();
  });

  it("re-enables Promote for the new item after an item switch mid-flight (#9369 Codex P2)", async () => {
    let resolveFirst: (() => void) | null = null;
    const promoteRevision = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const onPromoted = vi.fn().mockResolvedValue(undefined);
    const view = render(
      <PromoteForm
        itemId="42"
        loadRevisions={async () => revisionsSummary()}
        promoteRevision={promoteRevision}
        onPromoted={onPromoted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-select")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(promoteRevision).toHaveBeenCalledWith("42", 2);
    });
    expect(
      (screen.getByTestId("editor-promote") as HTMLButtonElement).disabled,
    ).toBe(true);

    view.rerender(
      <PromoteForm
        itemId="43"
        loadRevisions={async () => revisionsSummary()}
        promoteRevision={promoteRevision}
        onPromoted={onPromoted}
      />,
    );
    // Working state resets per item even though the old flight is pending.
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-promote") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    await act(async () => {
      resolveFirst?.();
      await Promise.resolve();
    });
    expect(onPromoted).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-promote-ok")).toBeNull();

    // The new item can still promote normally.
    fireEvent.click(screen.getByTestId("editor-promote"));
    await waitFor(() => {
      expect(onPromoted).toHaveBeenCalledWith("43", 2);
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-ok")).toBeTruthy();
    });
  });
});
