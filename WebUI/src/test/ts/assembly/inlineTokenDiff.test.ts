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
import {
  MAX_INLINE_DIFF_TOKENS,
  diffInlineTokens,
  tokenizeInlineValue,
  type InlineDiffSegment,
} from "../../../main/ts/assembly/inlineTokenDiff";

function joined(segments: readonly InlineDiffSegment[]): string {
  return segments.map((segment) => segment.text).join("");
}

function marked(segments: readonly InlineDiffSegment[]): string {
  return segments
    .map((segment) =>
      segment.kind === "same"
        ? segment.text
        : segment.kind === "added"
          ? `[+${segment.text}+]`
          : `[-${segment.text}-]`,
    )
    .join("");
}

describe("inlineTokenDiff", () => {
  it("round-trips every character through the tokenizer", () => {
    const samples = [
      "Hello world",
      "  leading and trailing  ",
      "<p class=\"x\">Hi &amp; bye</p>",
      "line one\nline two\tTabbed",
      "café — 日本語 🚀",
      "",
    ];
    for (const sample of samples) {
      expect(tokenizeInlineValue(sample).join("")).toBe(sample);
    }
  });

  it("returns no segments for two empty values and a single same segment for equal values", () => {
    expect(diffInlineTokens("", "")).toEqual({
      left: [],
      right: [],
      truncated: false,
    });
    expect(diffInlineTokens("same text", "same text")).toEqual({
      left: [{ kind: "same", text: "same text" }],
      right: [{ kind: "same", text: "same text" }],
      truncated: false,
    });
  });

  it("marks only the changed word as removed on the left and added on the right", () => {
    const diff = diffInlineTokens("Title one", "Title two");
    expect(marked(diff.left)).toBe("Title [-one-]");
    expect(marked(diff.right)).toBe("Title [+two+]");
    expect(joined(diff.left)).toBe("Title one");
    expect(joined(diff.right)).toBe("Title two");
  });

  it("handles insertions and deletions in the middle while preserving whitespace", () => {
    const inserted = diffInlineTokens("a b c", "a b bold c");
    expect(marked(inserted.left)).toBe("a b c");
    expect(marked(inserted.right)).toBe("a b [+bold +]c");

    const removed = diffInlineTokens("a b old c", "a b c");
    expect(marked(removed.left)).toBe("a b [-old -]c");
    expect(marked(removed.right)).toBe("a b c");
  });

  it("treats an empty side as fully added or fully removed", () => {
    const fromEmpty = diffInlineTokens("", "new value");
    expect(fromEmpty.left).toEqual([]);
    expect(marked(fromEmpty.right)).toBe("[+new value+]");

    const toEmpty = diffInlineTokens("old value", "");
    expect(marked(toEmpty.left)).toBe("[-old value-]");
    expect(toEmpty.right).toEqual([]);
  });

  it("keeps HTML and script markup as plain segment text", () => {
    const left = "<script>alert('x')</script>";
    const right = "<img src=x onerror=alert(1)>";
    const diff = diffInlineTokens(left, right);
    expect(joined(diff.left)).toBe(left);
    expect(joined(diff.right)).toBe(right);
    // Every segment is inert data — the helper never emits markup strings.
    for (const segment of [...diff.left, ...diff.right]) {
      expect(typeof segment.text).toBe("string");
      expect(["same", "added", "removed"]).toContain(segment.kind);
    }
  });

  it("preserves exact whitespace runs for identical whitespace-heavy values", () => {
    const left = "a\t\tb\n\n c";
    const right = "a\t\tb\n\n c ";
    const diff = diffInlineTokens(left, right);
    expect(joined(diff.left)).toBe(left);
    expect(joined(diff.right)).toBe(right);
    expect(marked(diff.right)).toBe("a\t\tb\n\n c[+ +]");
  });

  it("falls back to a whole-value diff beyond the token budget", () => {
    const words = (prefix: string, n: number) =>
      Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");
    const left = words("l", MAX_INLINE_DIFF_TOKENS + 5);
    const right = words("r", MAX_INLINE_DIFF_TOKENS + 5);
    const diff = diffInlineTokens(left, right);
    expect(diff.truncated).toBe(true);
    expect(diff.left).toEqual([{ kind: "removed", text: left }]);
    expect(diff.right).toEqual([{ kind: "added", text: right }]);
  });

  it("does not flag large identical values as truncated", () => {
    const value = Array.from({ length: MAX_INLINE_DIFF_TOKENS + 5 }, (_, i) => `w${i}`).join(" ");
    const diff = diffInlineTokens(value, value);
    expect(diff.truncated).toBe(false);
    expect(diff.left).toEqual([{ kind: "same", text: value }]);
  });
});
