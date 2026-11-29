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
 * npm parity for the timeago migration (issue #7379, parent audit #5627).
 *
 * The deleted vendored 1.6.3 copy and the npm 1.6.7 dist share a stable
 * consumer API across that range, but this file pins it instead of assuming
 * it: the harness loads the real `jquery-migrate` + `timeago` npm dists in
 * production order (jquery 4 dropped `$.isFunction`, which the dist touches;
 * published pages ship migrate alongside it — same ordering as the #7177
 * cookie harness), then asserts fuzzy-timestamp rendering end to end.
 */

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MODULE_ROOT = resolve(__dirname, "../../../..");

function loadDist(relativePath) {
  const src = readFileSync(join(MODULE_ROOT, relativePath), "utf8");
  new Function("window", "jQuery", "$", src)(
    globalThis.window,
    globalThis.jQuery,
    globalThis.$,
  );
}

beforeAll(() => {
  // timeago loads first WITHOUT migrate: the negative-control test below
  // proves the dist genuinely needs the migrate edge that every published
  // common_js widget entry declares (see widgetCommonJsMigrateEdges.test.js
  // and projects/sitemanage .../rxconfig/Resources/percSystem.xml).
  loadDist("node_modules/timeago/jquery.timeago.js");
});

describe("timeago npm dist fuzzy-timestamp parity (issue #7379)", () => {
  it("fails fast without jquery-migrate on the shipped jQuery 4", () => {
    // The 1.6.7 dist calls the removed $.isFunction/$.trim APIs; the
    // vendored 1.6.3 never did, so this throw is the upgrade delta that
    // the widget-XML migrate edges exist to prevent on published pages.
    expect(() => $.timeago(new Date())).toThrow(TypeError);
    // Production loads migrate before the bundle from here on — mirror it.
    loadDist("node_modules/jquery-migrate/dist/jquery-migrate.js");
  });

  it("registers the plugin from the npm dist", () => {
    expect(typeof $.timeago, "$.timeago missing from the npm dist").toBe(
      "function",
    );
    expect(typeof $.fn.timeago, "$.fn.timeago missing from the npm dist").toBe(
      "function",
    );
  });

  it("renders 'less than a minute ago' for the current instant", () => {
    expect($.timeago(new Date())).toBe("less than a minute ago");
  });

  it("renders minute-scale distances the 1.6.x way", () => {
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    expect($.timeago(tenMinutesAgo)).toBe("10 minutes ago");
  });

  it("renders hour-scale distances the 1.6.x way", () => {
    const anHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    expect($.timeago(anHourAgo)).toBe("about an hour ago");
  });

  it("rewrites a <time> element's text on published-page markup", () => {
    const iso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const el = document.createElement("time");
    el.setAttribute("class", "timeago");
    el.setAttribute("datetime", iso);
    el.textContent = iso;
    document.body.appendChild(el);
    try {
      $(el).timeago();
      expect(el.textContent).toBe("10 minutes ago");
    } finally {
      el.remove();
    }
  });
});
