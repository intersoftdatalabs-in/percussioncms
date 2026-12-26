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
import { FileDriverFields } from "@/publishing/components/drivers/FileDriverFields";

function input(id: string): HTMLInputElement {
  const el = document.getElementById(id) as HTMLInputElement | null;
  if (!el) {
    throw new Error(`missing element #${id}`);
  }
  return el;
}

/**
 * Direct branch coverage for FileDriverFields (#9199): FTPS/SFTP required
 * matrix, secret masking, S3 alias + region control switching. Canonical
 * key coverage lives in fileDriverFields.test.tsx.
 */
describe("FileDriverFields driver switching (#9199)", () => {
  it("requires the FTPS password and masks password + private key", () => {
    render(
      <FileDriverFields driver="FTPS" properties={{}} onChange={vi.fn()} />,
    );
    expect(screen.getByTestId("driver-ftps")).toBeTruthy();
    expect(input("drv-password").type).toBe("password");
    expect(input("drv-password").getAttribute("aria-required")).toBe("true");
    expect(input("drv-privateKey").type).toBe("password");
    expect(input("drv-privateKey").getAttribute("aria-required")).toBeNull();
    expect(input("drv-folder").getAttribute("aria-required")).toBeNull();
  });

  it("does not require the SFTP password (key auth) but still masks it", () => {
    const onChange = vi.fn();
    render(
      <FileDriverFields driver="SFTP" properties={{}} onChange={onChange} />,
    );
    expect(input("drv-password").type).toBe("password");
    expect(input("drv-password").getAttribute("aria-required")).toBeNull();
    fireEvent.change(input("drv-privateKey"), {
      target: { value: "/keys/id_rsa" },
    });
    expect(onChange).toHaveBeenCalledWith("privateKey", "/keys/id_rsa");
  });

  it("masks the S3 access and secret keys under the short 'S3' alias", () => {
    render(<FileDriverFields driver="S3" properties={{}} onChange={vi.fn()} />);
    expect(screen.getByTestId("driver-s3")).toBeTruthy();
    expect(input("drv-accesskey").type).toBe("password");
    expect(input("drv-securitykey").type).toBe("password");
    expect(input("drv-bucketlocation").type).toBe("text");
  });

  it("renders a region select when regions are supplied and writes 'region'", () => {
    const onChange = vi.fn();
    render(
      <FileDriverFields
        driver="AMAZONS3"
        properties={{ region: "us-east-1" }}
        onChange={onChange}
        regions={["us-east-1", "eu-west-1"]}
      />,
    );
    const select = document.getElementById("drv-region") as HTMLSelectElement;
    expect(select.tagName).toBe("SELECT");
    expect(select.value).toBe("us-east-1");
    fireEvent.change(select, { target: { value: "eu-west-1" } });
    expect(onChange).toHaveBeenCalledWith("region", "eu-west-1");
  });

  it("falls back to a free-text region input when no regions are supplied", () => {
    const onChange = vi.fn();
    render(
      <FileDriverFields
        driver="AMAZONS3"
        properties={{ region: "custom-region" }}
        onChange={onChange}
      />,
    );
    const region = input("drv-region");
    expect(region.tagName).toBe("INPUT");
    expect(region.value).toBe("custom-region");
    fireEvent.change(region, { target: { value: "other-region" } });
    expect(onChange).toHaveBeenCalledWith("region", "other-region");
  });
});
