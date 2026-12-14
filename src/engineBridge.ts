import { invoke, isTauri } from "@tauri-apps/api/core";

// Debug only, with a fixed synthetic request on the Rust side.
export async function checkLocalEngine(): Promise<boolean> {
  if (!import.meta.env.DEV || !isTauri()) return false;
  return invoke<boolean>("check_local_engine");
}
