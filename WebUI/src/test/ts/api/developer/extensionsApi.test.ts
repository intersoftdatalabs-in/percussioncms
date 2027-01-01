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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PATHS } from "../../../../main/ts/api/paths";
import {
  EXTENSION_DESIGN_GAPS,
  JEXL_EXTENSION_INTERFACE,
  createExtension,
  deleteExtension,
  extensionClassName,
  extensionScriptBody,
  formatExtensionInterfaces,
  getExtensionDetail,
  hasJexlExtensionInterface,
  extensionStringListFingerprint,
  isExtensionWriteReady,
  isImmutableExtension,
  isImmutableExtensionContext,
  isJavaScriptExtensionHandler,
  isValidExtensionName,
  isValidExtensionReference,
  isValidExtensionResourceUrl,
  listExtensions,
  normalizeExtensionName,
  normalizeExtensionStringList,
  normalizeInitParameters,
  normalizeSupportedInterfaces,
  parseExtensionInterfaces,
  saveExtension,
  unwrapExtension,
  wrapExtensionForWire,
} from "../../../../main/ts/api/developer/extensionsApi";

describe("unwrapExtension", () => {
  it("unwraps Jackson Extension root envelope", () => {
    const unwrapped = unwrapExtension({
      Extension: {
        extensionName: "my_user_ext",
        fqn: "Java/user/my_user_ext",
      },
    });
    expect(unwrapped.extensionName).toBe("my_user_ext");
    expect(unwrapped.fqn).toBe("Java/user/my_user_ext");
  });

  it("returns empty object for null payload", () => {
    expect(unwrapExtension(null)).toEqual({});
  });
});

describe("extension name and immutability helpers", () => {
  it("trims names", () => {
    expect(normalizeExtensionName("  my_ext  ")).toBe("my_ext");
    expect(normalizeExtensionName("")).toBe("");
    expect(normalizeExtensionName(null)).toBe("");
  });

  it("accepts Java identifier names and rejects junk", () => {
    expect(isValidExtensionName("my_user_ext")).toBe(true);
    expect(isValidExtensionName("MyExt")).toBe(true);
    expect(isValidExtensionName("_priv")).toBe(true);
    expect(isValidExtensionName("")).toBe(false);
    expect(isValidExtensionName("has space")).toBe(false);
    expect(isValidExtensionName("1bad")).toBe(false);
    expect(isValidExtensionName("a/b")).toBe(false);
    expect(isValidExtensionName("a-b")).toBe(false);
    expect(isValidExtensionName("Übung")).toBe(true);
  });

  it("detects immutable system and handler contexts", () => {
    expect(isImmutableExtensionContext("global/percussion/")).toBe(true);
    expect(isImmutableExtensionContext("global/percussion")).toBe(true);
    expect(isImmutableExtensionContext("handlers/")).toBe(true);
    expect(isImmutableExtensionContext("user/")).toBe(false);
    expect(isImmutableExtension(null)).toBe(false);
    expect(
      isImmutableExtension({
        context: "global/percussion/",
        handlerName: "Java",
        extensionName: "sys_add",
      }),
    ).toBe(true);
    expect(
      isImmutableExtension({
        context: "user/",
        handlerName: "ExtensionHandler",
        extensionName: "Java",
      }),
    ).toBe(true);
    expect(
      isImmutableExtension({
        context: "user/",
        handlerName: "Java",
        extensionName: "my_user_ext",
      }),
    ).toBe(false);
    expect(
      isImmutableExtension({
        context: "user/",
        handlerName: "",
        extensionName: "orphan",
      }),
    ).toBe(true);
  });

  it("requires name, interfaces, and className for Java create", () => {
    expect(
      isExtensionWriteReady({
        isNew: true,
        name: "",
        interfaces: ["com.percussion.extension.IPSUdfProcessor"],
        className: "com.example.MyExt",
      }),
    ).toBe(false);
    expect(
      isExtensionWriteReady({
        isNew: true,
        name: "my_user_ext",
        interfaces: [],
        className: "com.example.MyExt",
      }),
    ).toBe(false);
    expect(
      isExtensionWriteReady({
        isNew: true,
        name: "my_user_ext",
        interfaces: ["com.percussion.extension.IPSUdfProcessor"],
        className: "",
      }),
    ).toBe(false);
    expect(
      isExtensionWriteReady({
        isNew: true,
        name: "my_user_ext",
        interfaces: ["com.percussion.extension.IPSUdfProcessor"],
        className: "com.example.MyExt",
      }),
    ).toBe(true);
    expect(
      isExtensionWriteReady({
        isNew: false,
        name: "my_user_ext",
        interfaces: ["com.percussion.extension.IPSUdfProcessor"],
        className: "com.example.MyExt",
        immutable: true,
      }),
    ).toBe(false);
  });

  it("requires scriptBody (not className) for JavaScript create (#8181)", () => {
    expect(isJavaScriptExtensionHandler("JavaScript")).toBe(true);
    expect(isJavaScriptExtensionHandler(" javascript ")).toBe(true);
    expect(isJavaScriptExtensionHandler("Java")).toBe(false);
    expect(isJavaScriptExtensionHandler(undefined)).toBe(false);
    expect(extensionScriptBody({ scriptBody: "return 1;" })).toBe("return 1;");
    expect(extensionScriptBody(undefined)).toBe("");
    // className alone does not satisfy a JavaScript handler.
    expect(
      isExtensionWriteReady({
        isNew: true,
        name: "my_js_ext",
        interfaces: ["com.percussion.extension.IPSUdfProcessor"],
        className: "com.example.MyExt",
        handlerName: "JavaScript",
      }),
    ).toBe(false);
    // scriptBody satisfies it, with or without className.
    expect(
      isExtensionWriteReady({
        isNew: true,
        name: "my_js_ext",
        interfaces: ["com.percussion.extension.IPSUdfProcessor"],
        className: "",
        scriptBody: "return d.getHours();",
        handlerName: "JavaScript",
      }),
    ).toBe(true);
    // Java still requires className and ignores scriptBody.
    expect(
      isExtensionWriteReady({
        isNew: true,
        name: "my_user_ext",
        interfaces: ["com.percussion.extension.IPSUdfProcessor"],
        className: "",
        scriptBody: "return 1;",
        handlerName: "Java",
      }),
    ).toBe(false);
    // Custom handlers keep the historical no-init-param requirement.
    expect(
      isExtensionWriteReady({
        isNew: true,
        name: "my_custom_ext",
        interfaces: ["com.percussion.extension.IPSUdfProcessor"],
        className: "",
        handlerName: "Oracle",
      }),
    ).toBe(true);
  });
  it("parses and formats interface lists", () => {
    expect(parseExtensionInterfaces("a\nb\n\nc")).toEqual(["a", "b", "c"]);
    expect(formatExtensionInterfaces(["a", "b"])).toBe("a\nb");
    expect(extensionClassName({ className: " com.example.X " })).toBe("com.example.X");
    expect(extensionClassName(undefined)).toBe("");
  });

  it("coerces Jackson single-string supportedInterfaces (#4241)", () => {
    expect(normalizeSupportedInterfaces("com.percussion.extension.IPSUdfProcessor")).toEqual([
      "com.percussion.extension.IPSUdfProcessor",
    ]);
    expect(formatExtensionInterfaces("com.percussion.extension.IPSUdfProcessor")).toBe(
      "com.percussion.extension.IPSUdfProcessor",
    );
    expect(normalizeSupportedInterfaces(["a", "b"])).toEqual(["a", "b"]);
    expect(normalizeSupportedInterfaces(null)).toEqual([]);
    // Unexpected object wrapper → empty (do not invent entries).
    expect(normalizeSupportedInterfaces({ item: ["a"] })).toEqual([]);
  });

  it("flattens Jackson initParameters entry list for className (#4241)", () => {
    const flat = normalizeInitParameters({
      entry: [
        { key: "com.percussion.extension.version", value: 1 },
        { key: "className", value: "com.percussion.generic.PSAdd" },
      ],
    });
    expect(flat).toEqual({
      "com.percussion.extension.version": "1",
      className: "com.percussion.generic.PSAdd",
    });
    expect(
      extensionClassName({
        entry: [{ key: "className", value: "com.percussion.generic.PSAdd" }],
      }),
    ).toBe("com.percussion.generic.PSAdd");
  });
});

describe("extension resource list helpers (#9408)", () => {
  it("normalizes string lists from arrays, bare strings, and blanks", () => {
    expect(normalizeExtensionStringList([" a ", "", "  ", "b"])).toEqual(["a", "b"]);
    expect(normalizeExtensionStringList("https://example.com/a")).toEqual([
      "https://example.com/a",
    ]);
    expect(normalizeExtensionStringList(null)).toEqual([]);
    expect(normalizeExtensionStringList({ item: ["a"] })).toEqual([]);
    expect(extensionStringListFingerprint([" a ", ""])).toBe(
      extensionStringListFingerprint(["a"]),
    );
  });

  it("validates absolute resource URLs like ExtensionAdaptor.toUrls", () => {
    expect(isValidExtensionResourceUrl("https://example.com/a.html")).toBe(true);
    expect(isValidExtensionResourceUrl("file:sys_resources/ext/res.html")).toBe(true);
    expect(isValidExtensionResourceUrl("not a url")).toBe(false);
    expect(isValidExtensionResourceUrl("https://example.com/a b.html")).toBe(false);
    expect(isValidExtensionResourceUrl("no-scheme/path")).toBe(false);
    expect(isValidExtensionResourceUrl("")).toBe(false);
  });

  it("validates extension references like PSExtensionRef(fullName)", () => {
    expect(isValidExtensionReference("Java/user/my_ext")).toBe(true);
    expect(isValidExtensionReference("Java/global/percussion/generic/sys_ToUpperCase")).toBe(true);
    expect(isValidExtensionReference("JavaScript/user/helper_ext")).toBe(true);
    expect(isValidExtensionReference("JavaScript/user/helper-ext")).toBe(false);
    expect(isValidExtensionReference("no-slashes")).toBe(false);
    expect(isValidExtensionReference("Java/user")).toBe(false);
    expect(isValidExtensionReference("Java//name")).toBe(false);
    expect(isValidExtensionReference("Java/user/bad name")).toBe(false);
    expect(isValidExtensionReference("")).toBe(false);
  });

  it("normalizes GET detail resource lists in withGaps", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    try {
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            Extension: {
              extensionName: "my_user_ext",
              restoreRequestParamsOnError: true,
              resourceLocations: "https://example.com/single.html",
              suppliedResources: ["https://example.com/s.js"],
              requiredApplications: ["Java/user/other_ext"],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      const detail = await getExtensionDetail("my_user_ext");
      expect(detail.restoreRequestParamsOnError).toBe(true);
      expect(detail.resourceLocations).toEqual(["https://example.com/single.html"]);
      expect(detail.suppliedResources).toEqual(["https://example.com/s.js"]);
      expect(detail.requiredApplications).toEqual(["Java/user/other_ext"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("wraps resource lists and clears empty lists with a blank sentinel", () => {
    expect(
      wrapExtensionForWire({
        extensionName: "my_user_ext",
        supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
        resourceLocations: ["https://example.com/a.html"],
        suppliedResources: ["https://example.com/s.js"],
        requiredApplications: ["Java/user/other_ext"],
        restoreRequestParamsOnError: true,
      }).Extension,
    ).toEqual(
      expect.objectContaining({
        resourceLocations: ["https://example.com/a.html"],
        suppliedResources: ["https://example.com/s.js"],
        requiredApplications: ["Java/user/other_ext"],
        restoreRequestParamsOnError: true,
      }),
    );
    expect(
      wrapExtensionForWire({
        extensionName: "my_user_ext",
        supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
        resourceLocations: [],
        suppliedResources: [],
        requiredApplications: [],
      }).Extension,
    ).toEqual(
      expect.objectContaining({
        resourceLocations: [""],
        suppliedResources: [""],
        requiredApplications: [""],
      }),
    );
  });
});

describe("JEXL extension derivation (#9806)", () => {
  it("matches only the exact IPSJexlExpression interface (server derivation)", () => {
    expect(JEXL_EXTENSION_INTERFACE).toBe("com.percussion.extension.IPSJexlExpression");
    expect(hasJexlExtensionInterface([JEXL_EXTENSION_INTERFACE])).toBe(true);
    expect(
      hasJexlExtensionInterface([
        "com.percussion.extension.IPSUdfProcessor",
        JEXL_EXTENSION_INTERFACE,
      ]),
    ).toBe(true);
    // Bare-string wire form and surrounding whitespace normalize like the server list.
    expect(hasJexlExtensionInterface(JEXL_EXTENSION_INTERFACE)).toBe(true);
    expect(hasJexlExtensionInterface([`  ${JEXL_EXTENSION_INTERFACE}  `])).toBe(true);
    // Case, prefix, and suffix variants are not the Java class name.
    expect(hasJexlExtensionInterface(["com.percussion.extension.ipsjexlexpression"])).toBe(false);
    expect(hasJexlExtensionInterface(["IPSJexlExpression"])).toBe(false);
    expect(hasJexlExtensionInterface([`${JEXL_EXTENSION_INTERFACE}Fake`])).toBe(false);
    expect(hasJexlExtensionInterface([])).toBe(false);
    expect(hasJexlExtensionInterface(undefined)).toBe(false);
    expect(hasJexlExtensionInterface(null)).toBe(false);
  });

  it("never sends the dead read-only jexlExtension write field", () => {
    const body = {
      extensionName: "my_user_ext",
      supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
      // Legacy untyped callers may still carry the ignored flag; the wire
      // body must drop it (ExtensionWriteBody no longer declares it).
      jexlExtension: true,
    } as unknown as Parameters<typeof wrapExtensionForWire>[0];
    const wire = wrapExtensionForWire(body).Extension as Record<string, unknown>;
    expect(wire).not.toHaveProperty("jexlExtension");
    expect(wire.supportedInterfaces).toEqual(["com.percussion.extension.IPSUdfProcessor"]);
  });
});

describe("extension wire wrap", () => {
  it("wraps POST/PUT under Extension root with entry-list initParameters", () => {
    expect(
      wrapExtensionForWire({
        extensionName: "my_user_ext",
        supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
        initParameters: { className: "com.example.MyExt" },
      }),
    ).toEqual({
      Extension: {
        extensionName: "my_user_ext",
        supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
        initParameters: {
          entry: [{ key: "className", value: "com.example.MyExt" }],
        },
      },
    });
  });

  it("keeps EXTENSION_DESIGN_GAPS empty now that writes ship", () => {
    expect(EXTENSION_DESIGN_GAPS.some((g) => /install/i.test(g.message ?? ""))).toBe(false);
    expect(EXTENSION_DESIGN_GAPS.some((g) => /method map/i.test(g.message ?? ""))).toBe(
      false,
    );
    expect(
      EXTENSION_DESIGN_GAPS.some((g) => /parameter dialog/i.test(g.message ?? "")),
    ).toBe(false);
    expect(EXTENSION_DESIGN_GAPS).toEqual([]);
  });

  it("wraps method map as a JSON array", () => {
    expect(
      wrapExtensionForWire({
        extensionName: "my_user_ext",
        supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
        methods: {
          productVersion: {
            name: "productVersion",
            returnType: "java.lang.String",
            description: "ver",
            parameters: [],
          },
        },
      }),
    ).toEqual({
      Extension: {
        extensionName: "my_user_ext",
        supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
        methods: [
          {
            name: "productVersion",
            returnType: "java.lang.String",
            description: "ver",
            parameters: [],
          },
        ],
      },
    });
  });

  it("sends a blank-name row so JAXB can clear an empty method map", () => {
    expect(
      wrapExtensionForWire({
        extensionName: "my_user_ext",
        supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
        methods: {},
      }).Extension,
    ).toEqual(
      expect.objectContaining({
        methods: [{ name: "" }],
      }),
    );
  });

  it("sends runtime parameters through and a blank-name row to clear", () => {
    expect(
      wrapExtensionForWire({
        extensionName: "my_user_ext",
        supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
        runtimeParameters: [
          { name: "htmlParams", dataType: "java.util.Map", description: "params" },
        ],
      }).Extension,
    ).toEqual(
      expect.objectContaining({
        runtimeParameters: [
          { name: "htmlParams", dataType: "java.util.Map", description: "params" },
        ],
      }),
    );
    expect(
      wrapExtensionForWire({
        extensionName: "my_user_ext",
        supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
        runtimeParameters: [],
      }).Extension,
    ).toEqual(
      expect.objectContaining({
        runtimeParameters: [{ name: "" }],
      }),
    );
  });
});

describe("extensionsApi write paths", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  it("lists and loads extensions", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse([{ extensionName: "sys_add", context: "global/percussion/" }]),
    );
    const list = await listExtensions();
    expect(list[0].extensionName).toBe("sys_add");
    expect(list[0].designGaps).toEqual([]);

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        Extension: {
          extensionName: "sys_add",
          fqn: "Java/global/percussion/sys_add",
          runtimeParameters: { name: "htmlParams", dataType: "java.util.Map" },
        },
      }),
    );
    const detail = await getExtensionDetail("sys_add");
    expect(detail.fqn).toBe("Java/global/percussion/sys_add");
    // JAXB single-object runtimeParameters normalizes to one row.
    expect(detail.runtimeParameters).toEqual([
      { name: "htmlParams", dataType: "java.util.Map", description: "" },
    ]);
    expect(String(fetchMock.mock.calls[1][0])).toContain(`${PATHS.EXTENSIONS}/item?key=`);
  });

  it("preserves server-provided designGaps on GET detail without client filtering", async () => {
    const gaps = [{ code: "EX_SERVER_GAP", message: "Server gap note" }];
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        Extension: {
          extensionName: "sys_add",
          designGaps: gaps,
        },
      }),
    );
    const detail = await getExtensionDetail("sys_add");
    expect(detail.designGaps).toEqual(gaps);
  });

  it("POSTs create body to /services/extensions", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        extensionName: "my_user_ext",
        fqn: "Java/user/my_user_ext",
        context: "user/",
      }),
    );
    const saved = await createExtension({
      extensionName: "my_user_ext",
      supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
      initParameters: { className: "com.example.MyExt" },
    });
    expect(saved.extensionName).toBe("my_user_ext");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(String(fetchMock.mock.calls[0][0])).toBe(PATHS.EXTENSIONS_ROOT);
    expect(JSON.parse(String(init.body))).toEqual({
      Extension: {
        extensionName: "my_user_ext",
        supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
        initParameters: {
          entry: [{ key: "className", value: "com.example.MyExt" }],
        },
      },
    });
  });

  it("PUTs save body to catalog/item?key=", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ extensionName: "my_user_ext", deprecated: true }),
    );
    const saved = await saveExtension("my_user_ext", {
      extensionName: "my_user_ext",
      supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
      initParameters: { className: "com.example.MyExt" },
      deprecated: true,
    });
    expect(saved.deprecated).toBe(true);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("PUT");
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      `${PATHS.EXTENSIONS}/item?key=${encodeURIComponent("my_user_ext")}`,
    );
  });

  it("DELETEs catalog/item?key=", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await deleteExtension("Java/user/my_user_ext");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("DELETE");
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      `${PATHS.EXTENSIONS}/item?key=${encodeURIComponent("Java/user/my_user_ext")}`,
    );
  });
});
