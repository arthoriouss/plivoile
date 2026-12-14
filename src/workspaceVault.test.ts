import { describe, expect, it } from "vitest";
import { seal, unlock } from "./vault";
import { restoreWorkspace, sealWorkspace } from "./workspaceVault";

const password = "synthetic-password-only";
const original = new TextEncoder().encode("Élodie Brume");
const copy = new TextEncoder().encode("PVL_ABC12345");

describe("encrypted workspace snapshots", () => {
  it("restores exact bytes and randomizes ciphertext", async () => {
    const first = await sealWorkspace(original, copy, password);
    const second = await sealWorkspace(original, copy, password);
    expect(first).not.toEqual(second);
    expect(new TextDecoder().decode(first)).not.toContain("Élodie Brume");
    expect(await restoreWorkspace(first, copy, password)).toEqual(original);
  });

  it("rejects altered copies, ciphertext and passwords", async () => {
    const vault = await sealWorkspace(original, copy, password);
    const altered = vault.slice();
    altered[altered.length - 1] ^= 1;
    await expect(restoreWorkspace(altered, copy, password)).rejects.toThrow();
    await expect(
      restoreWorkspace(vault, original, password),
    ).rejects.toThrow();
    await expect(
      restoreWorkspace(vault, copy, "wrong-synthetic-password"),
    ).rejects.toThrow();
  });

  it("preserves the legacy vault reader", async () => {
    const entries = [
      { value: "Fiction", token: "[[PER_0123456789AB]]", kind: "PER" },
    ];
    const legacy = new Uint8Array(
      await (await seal(entries, password)).arrayBuffer(),
    );
    expect(await unlock(legacy, password)).toEqual(entries);
    await expect(restoreWorkspace(legacy, copy, password)).rejects.toThrow();
  });
});
