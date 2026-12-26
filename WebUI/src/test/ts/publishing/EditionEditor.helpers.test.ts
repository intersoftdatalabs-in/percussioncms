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

import { describe, expect, it } from "vitest";
import type { EditionTaskSummary } from "@/api/publishing/designApi";
import {
  EDITION_TYPE_FORM_DEFAULT,
  EDITION_TYPE_OPTIONS,
  taskPhaseOf,
  tasksInPhase,
} from "@/publishing/design/EditionEditor";

/**
 * Direct tests for the exported EditionEditor task-phase helpers (#9199),
 * exercised only indirectly by the editor task suites.
 */
describe("EditionEditor exported type defaults (#9199)", () => {
  it("pins the edition-type selector options and default", () => {
    expect(EDITION_TYPE_OPTIONS).toEqual(["NORMAL", "AUTOMATIC"]);
    expect(EDITION_TYPE_FORM_DEFAULT).toBe("AUTOMATIC");
  });
});

describe("taskPhaseOf (#9199)", () => {
  it("prefers an explicit phase over the stored sequence", () => {
    expect(taskPhaseOf({ phase: "pre", sequence: 5 })).toBe("pre");
    expect(taskPhaseOf({ phase: "post", sequence: -9 })).toBe("post");
  });

  it("derives the phase from a negative stored sequence when phase is absent", () => {
    expect(taskPhaseOf({ sequence: -1 })).toBe("pre");
    expect(taskPhaseOf({ sequence: -100 })).toBe("pre");
  });

  it("treats zero, positive, and missing sequences as post-edition", () => {
    expect(taskPhaseOf({ sequence: 0 })).toBe("post");
    expect(taskPhaseOf({ sequence: 3 })).toBe("post");
    expect(taskPhaseOf({})).toBe("post");
  });

  it("ignores unrecognised phase spellings and falls back to sequence", () => {
    expect(taskPhaseOf({ phase: "PRE", sequence: -2 })).toBe("pre");
    expect(taskPhaseOf({ phase: "middle", sequence: 1 })).toBe("post");
  });
});

describe("tasksInPhase (#9199)", () => {
  const preA: EditionTaskSummary = { taskId: "a", sequence: -2 };
  const postB: EditionTaskSummary = { taskId: "b", sequence: 2 };
  const preC: EditionTaskSummary = { taskId: "c", phase: "pre", sequence: 9 };
  const postD: EditionTaskSummary = { taskId: "d" };
  const tasks = [preA, postB, preC, postD];

  it("splits tasks into phases preserving stored order", () => {
    expect(tasksInPhase(tasks, "pre")).toEqual([preA, preC]);
    expect(tasksInPhase(tasks, "post")).toEqual([postB, postD]);
  });

  it("returns an empty list for an empty task list and does not mutate input", () => {
    const snapshot = [...tasks];
    expect(tasksInPhase([], "pre")).toEqual([]);
    expect(tasksInPhase(tasks, "pre")).not.toBe(tasks);
    expect(tasks).toEqual(snapshot);
  });
});
