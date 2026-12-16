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

import { describe, expect, it, vi } from "vitest";
import {
  runDirtyPipelineStageSaves,
  type PipelineStageSaveCallback,
} from "../../../main/ts/developer/PipelineDetailPanel";

describe("runDirtyPipelineStageSaves", () => {
  it("runs only dirty stages in toolbar order and passes the save options", async () => {
    const order: string[] = [];
    const clean = vi.fn(async () => {
      order.push("clean");
      return true;
    });
    const first = vi.fn(async () => {
      order.push("first");
      return true;
    });
    const second = vi.fn(async () => {
      order.push("second");
      return true;
    });

    const ok = await runDirtyPipelineStageSaves(
      [
        [false, clean],
        [true, first],
        [true, second],
      ],
      { skipIrRefresh: true },
    );

    expect(ok).toBe(true);
    expect(order).toEqual(["first", "second"]);
    expect(clean).not.toHaveBeenCalled();
    expect(first).toHaveBeenCalledWith({ skipIrRefresh: true });
    expect(second).toHaveBeenCalledWith({ skipIrRefresh: true });
  });

  it("stops at the first dirty stage that returns false", async () => {
    const order: string[] = [];
    const first = vi.fn(async () => {
      order.push("first");
      return true;
    });
    const failing = vi.fn(async () => {
      order.push("failing");
      return false;
    });
    const later = vi.fn(async () => {
      order.push("later");
      return true;
    });

    const ok = await runDirtyPipelineStageSaves(
      [
        [true, first],
        [true, failing],
        [true, later],
      ],
      { skipIrRefresh: true },
    );

    expect(ok).toBe(false);
    expect(order).toEqual(["first", "failing"]);
    expect(later).not.toHaveBeenCalled();
  });

  it("awaits each dirty stage before starting the next", async () => {
    let resolveFirst!: (value: boolean) => void;
    const first: PipelineStageSaveCallback = () =>
      new Promise<boolean>((resolve) => {
        resolveFirst = resolve;
      });
    const second = vi.fn(async () => true);

    const pending = runDirtyPipelineStageSaves(
      [
        [true, first],
        [true, second],
      ],
      { skipIrRefresh: true },
    );

    await Promise.resolve();
    expect(second).not.toHaveBeenCalled();
    resolveFirst(true);
    await expect(pending).resolves.toBe(true);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("returns true without running any callback when no stage is dirty", async () => {
    const save = vi.fn(async () => false);

    await expect(
      runDirtyPipelineStageSaves([[false, save]], { skipIrRefresh: true }),
    ).resolves.toBe(true);
    expect(save).not.toHaveBeenCalled();
  });
});
