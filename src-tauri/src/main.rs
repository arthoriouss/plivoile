#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod export;
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![export::save_copy])
        .plugin(tauri_plugin_updater::Builder::new().build())
        .run(tauri::generate_context!())
        .expect("Impossible de démarrer Plivoile");
}
