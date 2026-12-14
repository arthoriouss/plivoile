import { invoke, isTauri } from "@tauri-apps/api/core";
export async function save(blob: Blob, name: string) {
  if (isTauri())
    return invoke<boolean>("save_copy", {
      name,
      bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
    });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  return true;
}
