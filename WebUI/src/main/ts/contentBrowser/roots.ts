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
 * Root scoping for the embeddable ContentBrowser (#8340).
 *
 * <p>The host contract takes {@code roots: 'sites' | 'assets' | 'all' | string[]}.
 * CMS folder paths are URL-style logical paths (always {@code /}), never OS
 * file paths. The browser maps named roots onto the standard CMS roots and
 * keeps an explicit {@code initialPath} only when it falls inside an allowed
 * root.</p>
 */

import type { ContentBrowserRoots } from "./types";

const ROOT_ALIASES: Record<string, string> = {
  sites: "/Sites",
  assets: "/Assets",
  all: "/",
};

/** Normalize a CMS logical path / root alias to a leading-slash path. */
export function normalizeContentBrowserRootPath(
  raw: string | null | undefined,
): string | null {
  let value = String(raw ?? "").trim().replace(/\\/g, "/");
  if (!value) {
    return null;
  }
  const alias = ROOT_ALIASES[value.toLowerCase()];
  if (alias) {
    return alias;
  }
  while (value.startsWith("//")) {
    value = value.slice(1);
  }
  if (!value.startsWith("/")) {
    value = `/${value}`;
  }
  value = value.replace(/\/{2,}/g, "/");
  return value.replace(/\/+$/, "") || "/";
}

/**
 * Resolve the requested root set into explicit allowed root paths.
 * Empty array means unrestricted ("all" / default).
 */
export function resolveContentBrowserRoots(
  roots: ContentBrowserRoots | null | undefined,
): string[] {
  if (roots == null) {
    return [];
  }
  const rawRoots = Array.isArray(roots) ? roots : [roots];
  const out: string[] = [];
  for (const raw of rawRoots) {
    const normalized = normalizeContentBrowserRootPath(raw);
    if (normalized == null) {
      continue;
    }
    if (normalized === "/") {
      // "all" (or an explicit "/") clears scoping entirely.
      return [];
    }
    if (!out.includes(normalized)) {
      out.push(normalized);
    }
  }
  return out;
}

/** Deepest common CMS path ancestor of the supplied paths. */
export function commonContentBrowserRootPath(
  paths: readonly string[],
): string {
  if (paths.length === 0) {
    return "/";
  }
  if (paths.length === 1) {
    return paths[0] ?? "/";
  }
  const segments = paths.map((p) => p.split("/").filter(Boolean));
  const first = segments[0] ?? [];
  const common: string[] = [];
  for (let i = 0; i < first.length; i += 1) {
    const seg = first[i];
    if (segments.every((parts) => parts[i] === seg)) {
      common.push(seg);
    } else {
      break;
    }
  }
  return common.length > 0 ? `/${common.join("/")}` : "/";
}

/** True when {@code path} is the root or a descendant of {@code root}. */
export function isContentBrowserPathWithinRoot(
  path: string | null | undefined,
  root: string,
): boolean {
  const normalizedPath = normalizeContentBrowserRootPath(path);
  const normalizedRoot = normalizeContentBrowserRootPath(root);
  if (normalizedPath == null || normalizedRoot == null) {
    return false;
  }
  if (normalizedRoot === "/") {
    return true;
  }
  if (
    normalizedPath === normalizedRoot ||
    normalizedPath.startsWith(`${normalizedRoot}/`)
  ) {
    return true;
  }
  // CM1 Assets root maps onto the repository //Folders/$System$/Assets folder.
  if (
    normalizedRoot === "/Assets" ||
    normalizedRoot.startsWith("/Assets/")
  ) {
    const repo =
      "/Folders/$System$/Assets" + normalizedRoot.slice("/Assets".length);
    return (
      normalizedPath === repo || normalizedPath.startsWith(`${repo}/`)
    );
  }
  return false;
}

/** True when a path falls inside any of the configured root paths. */
export function isContentBrowserPathWithinRoots(
  path: string | null | undefined,
  rootPaths: readonly string[],
): boolean {
  if (rootPaths.length === 0) {
    return true;
  }
  return rootPaths.some((root) =>
    isContentBrowserPathWithinRoot(path, root),
  );
}

/**
 * True when {@code path} is inside a root or is an ancestor container of
 * a configured root (browsable for nested multi-root drill-down).
 */
export function isContentBrowserPathBrowsableWithinRoot(
  path: string | null | undefined,
  root: string,
): boolean {
  if (isContentBrowserPathWithinRoot(path, root)) {
    return true;
  }
  const normalizedPath = normalizeContentBrowserRootPath(path);
  const normalizedRoot = normalizeContentBrowserRootPath(root);
  if (normalizedPath == null || normalizedRoot == null) {
    return false;
  }
  if (normalizedRoot === "/") {
    return true;
  }
  return normalizedRoot.startsWith(`${normalizedPath}/`);
}

/** True when {@code path} is browsable within any configured root. */
export function isContentBrowserPathBrowsableWithinRoots(
  path: string | null | undefined,
  rootPaths: readonly string[],
): boolean {
  if (rootPaths.length === 0) {
    return true;
  }
  return rootPaths.some((root) =>
    isContentBrowserPathBrowsableWithinRoot(path, root),
  );
}

/**
 * Effective ExplorerTree/list root path for the configured {@code roots}
 * and optional {@code initialPath}. An explicit initial path inside an
 * allowed root wins; otherwise the browser starts at the requested root.
 */
export function resolveContentBrowserRootPath(
  roots: ContentBrowserRoots | null | undefined,
  initialPath: string | null | undefined,
): string {
  const allowedRoots = resolveContentBrowserRoots(roots);
  const initial = normalizeContentBrowserRootPath(initialPath);
  if (initial != null) {
    if (
      allowedRoots.length === 0 ||
      allowedRoots.some((root) =>
        isContentBrowserPathWithinRoot(initial, root),
      )
    ) {
      return initial;
    }
    return commonContentBrowserRootPath(allowedRoots);
  }
  if (allowedRoots.length === 0) {
    return "/";
  }
  return commonContentBrowserRootPath(allowedRoots);
}
