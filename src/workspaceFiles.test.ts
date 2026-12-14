import { describe, expect, it } from "vitest";
import { maxWorkspaceDocument, workspaceExtension } from "./workspaceFiles";

describe("workspace file restrictions", () => {
  it("accepts supported document extensions", () => {
    expect(workspaceExtension({ name: "test.XLSX", size: 20 })).toBe("xlsx");
  });

  it("rejects oversized or unsupported files", () => {
    expect(() => workspaceExtension({ name: "test.exe", size: 20 })).toThrow();
    expect(() =>
      workspaceExtension({ name: "test.pdf", size: maxWorkspaceDocument + 1 }),
    ).toThrow();
  });
});
