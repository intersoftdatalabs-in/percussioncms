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
 * Developer Object Sorter preference persistence (#8124 / parent #1690).
 *
 * <p>One CMS user preference per catalog
 * ({@code developer.objectSorter.<catalog>}) stores the JSON sort mode and
 * custom row order through {@code /services/preferences}. This replaces the
 * earlier sessionStorage-only behavior so an operator's order survives a
 * closed tab and another browser.</p>
 *
 * <p>A sessionStorage copy is kept only as an instant-paint cache; the REST
 * value is authoritative.</p>
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  loadUserPreference,
  saveUserPreference,
} from "../api/developer/preferencesApi";
import {
  DEFAULT_OBJECT_SORTER_CATALOG,
  defaultObjectSorterPreference,
  isObjectSorterCatalog,
  objectSorterPreferenceName,
  parseObjectSorterPreferenceValue,
  serializeObjectSorterPreference,
  type ObjectSorterCatalog,
  type ObjectSorterPreference,
} from "./objectSorter";

/** Preference category/context used by Developer preferences (sys_preferences / private). */
export const OBJECT_SORTER_PREF_CATEGORY = "sys_preferences";
export const OBJECT_SORTER_PREF_CONTEXT = "private";

const CACHE_PREFIX = "perc.developer.objectSorter.v2";

function cacheKey(catalog: ObjectSorterCatalog): string {
  return `${CACHE_PREFIX}.${catalog}`;
}

/** Session-cache key for one catalog (instant-paint cache, not authoritative). */
export function objectSorterCacheKey(catalog: ObjectSorterCatalog): string {
  return cacheKey(catalog);
}

function readCache(catalog: ObjectSorterCatalog): ObjectSorterPreference {
  try {
    if (typeof sessionStorage === "undefined") {
      return defaultObjectSorterPreference();
    }
    const raw = sessionStorage.getItem(cacheKey(catalog));
    return raw ? parseObjectSorterPreferenceValue(raw) : defaultObjectSorterPreference();
  } catch {
    return defaultObjectSorterPreference();
  }
}

function writeCache(
  catalog: ObjectSorterCatalog,
  pref: ObjectSorterPreference,
): void {
  try {
    if (typeof sessionStorage === "undefined") {
      return;
    }
    sessionStorage.setItem(cacheKey(catalog), serializeObjectSorterPreference(pref));
  } catch {
    // Quota / private mode — server preference remains authoritative.
  }
}

/** Cached preference for instant paint (default when nothing cached). */
export function readCachedObjectSorterPreference(
  catalog: ObjectSorterCatalog = DEFAULT_OBJECT_SORTER_CATALOG,
): ObjectSorterPreference {
  return readCache(catalog);
}

/**
 * Load one catalog's saved order through the user-preferences API.
 *
 * @returns the stored preference, or the default when none is saved
 */
export async function loadObjectSorterPreference(
  catalog: ObjectSorterCatalog,
): Promise<ObjectSorterPreference> {
  const pref = await loadUserPreference(objectSorterPreferenceName(catalog));
  if (!pref) {
    return defaultObjectSorterPreference();
  }
  return parseObjectSorterPreferenceValue(pref.value);
}

/**
 * Persist one catalog's saved order for the signed-in user.
 *
 * @param userName signed-in user; required by PreferenceResource
 */
export async function saveObjectSorterPreference(
  catalog: ObjectSorterCatalog,
  pref: ObjectSorterPreference,
  userName: string,
): Promise<void> {
  await saveUserPreference({
    name: objectSorterPreferenceName(catalog),
    value: serializeObjectSorterPreference(pref),
    category: OBJECT_SORTER_PREF_CATEGORY,
    context: OBJECT_SORTER_PREF_CONTEXT,
    userName: userName.trim(),
  });
  writeCache(catalog, pref);
}

export type ObjectSorterPreferenceState = {
  /** Current effective preference (cache first, then server value). */
  pref: ObjectSorterPreference;
  /** True once the server load settled (success or failure). */
  loaded: boolean;
  /** Catalog whose server preference has finished loading (null while loading). */
  loadedCatalog: ObjectSorterCatalog | null;
  saving: boolean;
  /** True after the latest save succeeded (reset on each new save). */
  saved: boolean;
  saveError: unknown;
  /** Set when the stored preference could not be read (network/500). */
  loadError: unknown;
  /** Optimistically update, cache, and persist the preference. */
  persist: (next: ObjectSorterPreference) => void;
};

/**
 * Load and persist one catalog's Object Sorter preference.
 *
 * <p>Reads the session cache synchronously for the first render, then
 * replaces it with the server value. Saves are queued so fast successive
 * moves cannot land out of order.</p>
 */
export function useObjectSorterPreference(
  catalog: ObjectSorterCatalog,
  userName = "",
): ObjectSorterPreferenceState {
  const [pref, setPref] = useState<ObjectSorterPreference>(() => readCache(catalog));
  const [loaded, setLoaded] = useState(false);
  const [loadedCatalog, setLoadedCatalog] = useState<ObjectSorterCatalog | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveSeq = useRef(0);
  const mountedRef = useRef(true);
  const dirtyRef = useRef(false);
  const userRef = useRef(userName);
  userRef.current = userName;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    dirtyRef.current = false;
    // Invalidate any in-flight save's UI settlement from the previous catalog.
    saveSeq.current += 1;
    setSaving(false);
    setPref(readCache(catalog));
    setLoaded(false);
    setLoadedCatalog(null);
    setSaveError(null);
    setLoadError(null);
    setSaved(false);
    loadObjectSorterPreference(catalog)
      .then((loadedPref) => {
        if (cancelled || dirtyRef.current) return;
        setPref(loadedPref);
        writeCache(catalog, loadedPref);
      })
      .catch((err: unknown) => {
        // A missing preference is not an error (loadUserPreference returns
        // null); a rejection is a real read failure. Keep the cached order.
        if (!cancelled) setLoadError(err);
      })
      .finally(() => {
        if (!cancelled) {
          setLoaded(true);
          setLoadedCatalog(catalog);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [catalog]);

  const persist = useCallback(
    (next: ObjectSorterPreference) => {
      dirtyRef.current = true;
      setPref(next);
      writeCache(catalog, next);
      setSaveError(null);
      setSaved(false);
      setSaving(true);
      const seq = ++saveSeq.current;
      const isLatest = (): boolean =>
        mountedRef.current && seq === saveSeq.current;
      saveQueue.current = saveQueue.current
        .catch(() => undefined)
        .then(() => saveObjectSorterPreference(catalog, next, userRef.current))
        .then(() => {
          if (isLatest()) setSaved(true);
        })
        .catch((err: unknown) => {
          if (isLatest()) setSaveError(err);
        })
        .finally(() => {
          if (isLatest()) setSaving(false);
        });
    },
    [catalog],
  );

  return { pref, loaded, loadedCatalog, saving, saved, saveError, loadError, persist };
}

export { isObjectSorterCatalog };
