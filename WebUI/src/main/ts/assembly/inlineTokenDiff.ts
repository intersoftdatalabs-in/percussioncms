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

/**
 * Pure, XSS-safe inline token diff for the Assembly Compare Fields tab
 * (#9710, parent #8960).
 *
 * <p>Tokenizes both field values preserving every character (including
 * whitespace) and computes a longest-common-subsequence word diff. The result
 * is plain text segments only — callers render each segment as a React text
 * node, so untrusted field values containing HTML or script markup are never
 * parsed as markup and never need {@code dangerouslySetInnerHTML}.</p>
 */

/** Segment classification for the rendered inline diff. */
export type InlineDiffKind = "same" | "added" | "removed";

/** One contiguous run of characters sharing a diff classification. */
export interface InlineDiffSegment {
  readonly kind: InlineDiffKind;
  readonly text: string;
}

/** Per-side segment lists for the left (removed) and right (added) values. */
export interface InlineTokenDiff {
  readonly left: InlineDiffSegment[];
  readonly right: InlineDiffSegment[];
  /**
   * True when the inputs exceeded the LCS budget and the pair was degraded to
   * a whole-value removed/added pair instead of a token-level diff.
   */
  readonly truncated: boolean;
}

/**
 * Maximum token count per side for the quadratic LCS table (600 x 600 cells).
 * Larger values fall back to a whole-value diff so a pathological field value
 * cannot stall the browser.
 */
export const MAX_INLINE_DIFF_TOKENS = 600;

/** Word / whitespace / punctuation tokenizer that preserves all characters. */
const TOKEN_PATTERN = /[\p{L}\p{N}_]+|\s+|[^\s\p{L}\p{N}_]+/gu;

/**
 * Split a value into tokens whose concatenation is exactly {@code value}.
 * Whitespace runs and punctuation runs stay attached as their own tokens so
 * spans are preserved when segments are joined on render.
 */
export function tokenizeInlineValue(value: string): string[] {
  if (value === "") {
    return [];
  }
  const tokens = value.match(TOKEN_PATTERN);
  if (tokens == null) {
    return [value];
  }
  return tokens.join("") === value ? tokens : [value];
}

function pushSegment(
  segments: InlineDiffSegment[],
  kind: InlineDiffKind,
  text: string,
): void {
  if (text === "") {
    return;
  }
  const last = segments[segments.length - 1];
  if (last != null && last.kind === kind) {
    segments[segments.length - 1] = { kind, text: last.text + text };
    return;
  }
  segments.push({ kind, text });
}

/**
 * Compute an inline token diff between two field values.
 *
 * <p>Identical values produce a single "same" segment on both sides. Empty
 * sides produce an empty segment list for that side. Tokens only in the left
 * value are marked "removed" on the left; tokens only in the right value are
 * marked "added" on the right. Both sides share the same comparison, so the
 * highlighted spans line up token for token.</p>
 */
export function diffInlineTokens(left: string, right: string): InlineTokenDiff {
  if (left === right) {
    return {
      left: left === "" ? [] : [{ kind: "same", text: left }],
      right: right === "" ? [] : [{ kind: "same", text: right }],
      truncated: false,
    };
  }
  const a = tokenizeInlineValue(left);
  const b = tokenizeInlineValue(right);
  if (a.length > MAX_INLINE_DIFF_TOKENS || b.length > MAX_INLINE_DIFF_TOKENS) {
    const fallbackLeft: InlineDiffSegment[] = [];
    const fallbackRight: InlineDiffSegment[] = [];
    pushSegment(fallbackLeft, "removed", left);
    pushSegment(fallbackRight, "added", right);
    return {
      left: fallbackLeft,
      right: fallbackRight,
      truncated: true,
    };
  }
  const cols = b.length + 1;
  const dp = new Uint32Array((a.length + 1) * cols);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      dp[i * cols + j] =
        a[i] === b[j]
          ? dp[(i + 1) * cols + j + 1] + 1
          : Math.max(dp[(i + 1) * cols + j], dp[i * cols + j + 1]);
    }
  }
  const leftSegments: InlineDiffSegment[] = [];
  const rightSegments: InlineDiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      pushSegment(leftSegments, "same", a[i]);
      pushSegment(rightSegments, "same", b[j]);
      i += 1;
      j += 1;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
      pushSegment(leftSegments, "removed", a[i]);
      i += 1;
    } else {
      pushSegment(rightSegments, "added", b[j]);
      j += 1;
    }
  }
  while (i < a.length) {
    pushSegment(leftSegments, "removed", a[i]);
    i += 1;
  }
  while (j < b.length) {
    pushSegment(rightSegments, "added", b[j]);
    j += 1;
  }
  return { left: leftSegments, right: rightSegments, truncated: false };
}
