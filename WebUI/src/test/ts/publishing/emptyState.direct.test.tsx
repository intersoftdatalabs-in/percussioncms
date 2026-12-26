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
import { describe, expect, it, vi } from "vitest";
import { EmptyState } from "@/publishing/components/EmptyState";

/**
 * Direct branch coverage for {@link EmptyState} beyond the happy-path
 * title/CTA cases in emptyStates.test.tsx (#9199): optional slots are
 * omitted unless both halves of the CTA contract (label + handler) exist.
 */
describe("EmptyState optional slots (#9199)", () => {
  it("renders only the title when no next action or CTA is supplied", () => {
    render(<EmptyState title="Nothing staged" />);
    const root = screen.getByTestId("publish-empty-state");
    expect(root.getAttribute("role")).toBe("status");
    expect(screen.getByText("Nothing staged")).toBeTruthy();
    expect(root.querySelector("button")).toBeNull();
  });

  it("honours a caller-supplied testId", () => {
    render(<EmptyState title="No servers" testId="server-empty" />);
    expect(screen.getByTestId("server-empty")).toBeTruthy();
    expect(screen.queryByTestId("publish-empty-state")).toBeNull();
  });

  it("omits the CTA button when a label is given without a handler", () => {
    render(<EmptyState title="No servers" actionLabel="Add server" />);
    expect(screen.queryByText("Add server")).toBeNull();
  });

  it("omits the CTA button when a handler is given without a label", () => {
    const onAction = vi.fn();
    render(<EmptyState title="No servers" onAction={onAction} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("treats empty-string slots as absent", () => {
    render(
      <EmptyState
        title="No servers"
        nextAction=""
        actionLabel=""
        onAction={vi.fn()}
      />,
    );
    const root = screen.getByTestId("publish-empty-state");
    expect(root.querySelectorAll("p")).toHaveLength(1);
    expect(root.querySelector("button")).toBeNull();
  });

  it("applies actionTestId and fires the handler once per click", () => {
    const onAction = vi.fn();
    render(
      <EmptyState
        title="No servers"
        actionLabel="Add server"
        onAction={onAction}
        actionTestId="empty-add-server"
      />,
    );
    const button = screen.getByTestId("empty-add-server");
    expect(button.getAttribute("type")).toBe("button");
    fireEvent.click(button);
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
