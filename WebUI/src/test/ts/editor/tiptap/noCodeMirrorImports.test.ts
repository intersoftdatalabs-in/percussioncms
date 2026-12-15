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
 * No-CodeMirror contract for React/TipTap surfaces (#5701 slice 1 / #5745).
 *
 * The TipTap-native source view is a plain textarea (PR #5688) — the SPA
 * tree takes no {@code codemirror} / {@code @codemirror/*} npm dependency
 * and no CodeMirror module import. The CodeMirror 5 esbuild bundle
 * (`codemirror.bundle.*`, built by {@code modules/perc-common-ui-bundle})
 * exists only for the classic template/page-edit dialogs until the CM5
 * detach slice (#5746) retires it; the TinyMCE-hosted copy retired with
 * `modules/perc-tinymce` in #5734. It must never leak into
 * {@code src/main/ts}.
 *
 * Prose mentions of "CodeMirror" in comments are allowed; module imports,
 * require calls, package.json dependency entries, and bundle script
 * references are not.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const tsRoot = resolve(__dirname, "../../../../main/ts");
const frontendPackageJson = resolve(
  __dirname,
  "../../../../main/frontend/package.json",
);
const webuiPackageJson = resolve(__dirname, "../../../../../package.json");

const SCAN_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

/** Static/dynamic import or require of the CM5 package or any CM6 package. */
const CODEMIRROR_IMPORT_PATTERNS = [
  /from\s+["'](@codemirror\/[^"']+|codemirror)["']/,
  /import\s+["'](@codemirror\/[^"']+|codemirror)["']/,
  /import\s*\(\s*["'](@codemirror\/[^"']+|codemirror)["']/,
  /require\s*\(\s*["'](@codemirror\/[^"']+|codemirror)["']/,
  /codemirror\.bundle/,
];

function walkFiles(dir: string, acc: string[] = []): string[] {
  // Dirent names cost one readdir per directory with no per-entry statSync
  // syscall — that stat storm is what contends on Windows. Skip
  // non-source trees (.git included) and collect only scanned extensions.
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (
        entry.name === "node_modules" ||
        entry.name === "dist" ||
        entry.name === ".git"
      ) {
        continue;
      }
      walkFiles(join(dir, entry.name), acc);
    } else {
      const dot = entry.name.lastIndexOf(".");
      if (
        dot >= 0 &&
        SCAN_EXTENSIONS.has(entry.name.slice(dot).toLowerCase())
      ) {
        acc.push(join(dir, entry.name));
      }
    }
  }
  return acc;
}

function read(path: string): string {
  // Normalize CRLF/LF so assertions are portable on Windows checkouts.
  return readFileSync(path, "utf8").replace(/\r\n/g, "\n");
}

function dependencyNames(packageJsonPath: string): string[] {
  const pkg = JSON.parse(read(packageJsonPath)) as Record<string, unknown>;
  const names: string[] = [];
  for (const section of [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
  ]) {
    const deps = pkg[section];
    if (deps !== null && typeof deps === "object" && deps !== undefined) {
      names.push(...Object.keys(deps as Record<string, unknown>));
    }
  }
  return names;
}

describe("no CodeMirror imports in React/TipTap surfaces (#5745)", () => {
  it(
    "src/main/ts has no codemirror/@codemirror module import or bundle reference",
    () => {
      const offenders: string[] = [];
      for (const file of walkFiles(tsRoot)) {
        const text = read(file);
        if (CODEMIRROR_IMPORT_PATTERNS.some((pattern) => pattern.test(text))) {
          offenders.push(file);
        }
      }
      expect(offenders, "files importing CodeMirror").toEqual([]);
    },
    // Full-build I/O contention on Windows can stall the synchronous walk
    // past the default 20s vitest timeout; the walk is still sub-second
    // in isolation.
    120000,
  );

  it("SPA package.json manifests declare no codemirror dependency", () => {
    for (const manifest of [frontendPackageJson, webuiPackageJson]) {
      const offenders = dependencyNames(manifest).filter(
        (name) => name === "codemirror" || name.startsWith("@codemirror/"),
      );
      expect(offenders, `${manifest} codemirror deps`).toEqual([]);
    }
  });
});
