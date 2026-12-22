import { invoke, isTauri } from "@tauri-apps/api/core";
export async function save(blob: Blob, name: string) {
  if (isTauri())
    // The bytes go as they are: as a JSON list, a long PDF took seconds.
    return invoke<boolean>(
      "save_copy",
      new Uint8Array(await blob.arrayBuffer()),
      { headers: { "x-name": encodeURIComponent(name) } },
    );
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  return true;
}
